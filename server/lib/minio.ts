import * as MinIO from 'minio';

// Validate required MinIO environment variables
const minioEndpoint = process.env.MINIO_ENDPOINT;
const minioPort = process.env.MINIO_PORT;
const minioAccessKey = process.env.MINIO_ACCESS_KEY;
const minioSecretKey = process.env.MINIO_SECRET_KEY;
const bucketName = process.env.MINIO_BUCKET;

if (!minioEndpoint || !minioPort || !minioAccessKey || !minioSecretKey || !bucketName) {
  throw new Error(
    'Missing required MinIO environment variables: MINIO_ENDPOINT, MINIO_PORT, MINIO_ACCESS_KEY, MINIO_SECRET_KEY, MINIO_BUCKET. ' +
    'Please set them in your .env file.'
  );
}

const minioClient = new MinIO.Client({
  endPoint: minioEndpoint,
  port: parseInt(minioPort),
  useSSL: process.env.MINIO_USE_SSL === 'true',
  accessKey: minioAccessKey,
  secretKey: minioSecretKey,
});

(async () => {
  try {
    const exists = await minioClient.bucketExists(bucketName);
    if (!exists) {
      await minioClient.makeBucket(bucketName, 'us-east-1');
      console.log(`Created bucket: ${bucketName}`);
    }
  } catch (error) {
    console.error('MinIO initialization error:', error);
  }
})();

export default minioClient;
export { bucketName };

