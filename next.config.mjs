import process from 'node:process'
export default {
  outputFileTracingRoot: process.cwd(),
  output: 'export',
  devIndicators: false,
  images: { unoptimized: true },
  poweredByHeader: false,
}
