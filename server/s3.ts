import { Readable } from 'node:stream';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { decryptBuffer, encryptBuffer } from './crypto.ts';

export interface S3Config {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  prefix: string;
  forcePathStyle: boolean;
}

export interface StoredObjectInfo {
  key: string;
  fullKey: string;
  sizeBytes: number;
  lastModified: string;
}

export function loadS3Config(): S3Config | null {
  const endpoint = process.env.S3_ENDPOINT?.trim();
  const bucket = process.env.S3_BUCKET?.trim();
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }

  let region = process.env.S3_REGION?.trim() || '';
  if (!region) {
    // Auto-detect Backblaze B2 region from endpoint (e.g. https://s3.us-west-004.backblazeb2.com)
    const match = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
    region = match ? match[1] : 'us-east-1';
  }

  const rawPrefix = (process.env.S3_PREFIX || 'pinvault/').trim().replace(/^\/+/, '');
  const prefix = rawPrefix && !rawPrefix.endsWith('/') ? `${rawPrefix}/` : rawPrefix;

  return {
    endpoint,
    region,
    bucket,
    accessKeyId,
    secretAccessKey,
    prefix,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
  };
}

export class EncryptedS3Storage {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly prefix: string;
  private readonly encryptionKey: Buffer;

  constructor(config: S3Config, encryptionKey: Buffer) {
    this.bucket = config.bucket;
    this.prefix = config.prefix;
    this.encryptionKey = encryptionKey;
    this.client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      forcePathStyle: config.forcePathStyle,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  private toFullKey(relativeKey: string): string {
    const clean = relativeKey.replace(/^\/+/, '');
    if (clean.includes('..')) {
      throw new Error('Invalid object key.');
    }
    return this.prefix && !clean.startsWith(this.prefix)
      ? `${this.prefix}${clean}`
      : clean;
  }

  private toRelativeKey(fullKey: string): string {
    if (this.prefix && fullKey.startsWith(this.prefix)) {
      return fullKey.slice(this.prefix.length);
    }
    return fullKey;
  }

  /**
   * Encrypts bytes in memory using AES-256-GCM before uploading to Backblaze B2.
   * When onUploadProgress is passed, streams encrypted bytes in 64KB chunks so the
   * caller receives real-time Server -> Backblaze B2 byte progress.
   */
  async uploadEncrypted(
    relativeKey: string,
    plainBuffer: Buffer,
    originalContentType: string,
    onUploadProgress?: (loaded: number, total: number) => void
  ): Promise<{ key: string; encryptedSizeBytes: number; originalSizeBytes: number }> {
    const fullKey = this.toFullKey(relativeKey);
    const encrypted = encryptBuffer(plainBuffer, this.encryptionKey);
    const total = encrypted.length;

    let body: Buffer | Readable = encrypted;
    if (onUploadProgress) {
      let sent = 0;
      let offset = 0;
      const chunkSize = 64 * 1024;
      body = new Readable({
        read() {
          if (offset >= total) {
            this.push(null);
            return;
          }
          const end = Math.min(offset + chunkSize, total);
          const chunk = encrypted.subarray(offset, end);
          offset = end;
          sent += chunk.length;
          onUploadProgress(sent, total);
          this.push(chunk);
        },
      });
    }

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: fullKey,
        Body: body,
        ContentLength: total,
        ContentType: 'application/octet-stream',
        Metadata: {
          'orig-type': originalContentType,
          'orig-size': String(plainBuffer.length),
          enc: 'aes-256-gcm-pve1',
        },
      })
    );

    return {
      key: this.toRelativeKey(fullKey),
      encryptedSizeBytes: total,
      originalSizeBytes: plainBuffer.length,
    };
  }

  /**
   * Downloads an encrypted object from Backblaze B2 and decrypts it in memory.
   */
  async downloadDecrypted(
    relativeKey: string
  ): Promise<{ buffer: Buffer; contentType: string }> {
    const fullKey = this.toFullKey(relativeKey);
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: fullKey,
      })
    );

    if (!res.Body) {
      throw new Error('Object body is empty.');
    }

    const bytes = await res.Body.transformToByteArray();
    const encryptedBuf = Buffer.from(bytes);
    const plain = decryptBuffer(encryptedBuf, this.encryptionKey);
    const origType = res.Metadata?.['orig-type'] || 'application/octet-stream';

    return { buffer: plain, contentType: origType };
  }

  async exists(relativeKey: string): Promise<boolean> {
    const fullKey = this.toFullKey(relativeKey);
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: fullKey,
        })
      );
      return true;
    } catch (err: unknown) {
      const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
      if (e?.name === 'NotFound' || e?.name === 'NoSuchKey' || e?.$metadata?.httpStatusCode === 404) {
        return false;
      }
      throw err;
    }
  }

  async delete(relativeKey: string): Promise<void> {
    const fullKey = this.toFullKey(relativeKey);
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: fullKey,
      })
    );
  }

  /**
   * Lists objects under a relative prefix sorted NEWEST first.
   */
  async list(relativePrefix: string): Promise<StoredObjectInfo[]> {
    const fullPrefix = this.toFullKey(relativePrefix);
    const items: StoredObjectInfo[] = [];
    let continuationToken: string | undefined;

    do {
      const res = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: fullPrefix,
          ContinuationToken: continuationToken,
        })
      );

      for (const obj of res.Contents || []) {
        if (!obj.Key) continue;
        items.push({
          key: this.toRelativeKey(obj.Key),
          fullKey: obj.Key,
          sizeBytes: obj.Size || 0,
          lastModified: (obj.LastModified || new Date(0)).toISOString(),
        });
      }

      continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (continuationToken);

    items.sort((a, b) => b.lastModified.localeCompare(a.lastModified));
    return items;
  }

  /**
   * Strictly keeps only the newest `keepCount` objects (e.g. 3–5 backups) and deletes older ones.
   */
  async pruneOld(relativePrefix: string, keepCount: number): Promise<string[]> {
    const safeKeep = Math.max(1, Math.min(20, Math.floor(keepCount)));
    const items = await this.list(relativePrefix);
    const toDelete = items.slice(safeKeep);
    const deletedKeys: string[] = [];

    for (const item of toDelete) {
      try {
        await this.client.send(
          new DeleteObjectCommand({
            Bucket: this.bucket,
            Key: item.fullKey,
          })
        );
        deletedKeys.push(item.key);
      } catch (err) {
        console.error(`[S3 prune] Failed to delete ${item.fullKey}:`, err);
      }
    }

    return deletedKeys;
  }
}
