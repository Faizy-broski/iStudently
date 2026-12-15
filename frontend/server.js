#!/usr/bin/env node

// Next.js standalone server for cPanel/Passenger deployment
const { createServer } = require('http');
const { parse } = require('url');
const next = require('next');

// Production unless explicitly started for development: a missing NODE_ENV on the host used to run
// the whole site in dev mode (every route compiled on first visit, nothing optimised).
const dev = process.env.NODE_ENV === 'development';
const hostname = process.env.HOST || 'localhost';
const port = parseInt(process.env.PORT || '3000', 10);

// Initialize Next.js app
const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  createServer(async (req, res) => {
    try {
      const parsedUrl = parse(req.url, true);
      await handle(req, res, parsedUrl);
    } catch (err) {
      console.error('Error occurred handling', req.url, err);
      res.statusCode = 500;
      res.end('Internal server error');
    }
  }).listen(port, (err) => {
    if (err) throw err;
    console.log(`> Ready on http://${hostname}:${port} (${dev ? 'development' : 'production'} mode)`);
  });
});
