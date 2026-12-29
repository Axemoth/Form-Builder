// Public HTTPS endpoint only. Neon keeps the database and provider credentials.
const apiOrigin = process.env.AXEFORM_API_ORIGIN || (process.env.VERCEL === '1'
  ? 'https://br-billowing-dust-aq53gpvn-axeform.compute.c-8.us-east-1.aws.neon.tech'
  : process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000');

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Suite generation can take 120 seconds, plus database and transport time.
  experimental: { proxyTimeout: 150_000, cpus: 2 },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
  async rewrites() {
    return [
      {
        source: '/trpc/:path*',
        destination: `${apiOrigin}/trpc/:path*`,
      },
    ];
  },
};

export default nextConfig;
