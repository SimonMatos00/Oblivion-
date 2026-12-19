const api = process.env.API_ORIGIN
if (!api || !/^https:\/\/[a-z0-9.-]+$/i.test(api)) {
  throw new Error('Defina API_ORIGIN com HTTPS e sem barra final')
}

export default {
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  rewrites: [{ source: '/api/:path*', destination: api + '/api/:path*' }],
}
