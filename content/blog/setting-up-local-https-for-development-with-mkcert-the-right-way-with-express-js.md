---
title: "Setting Up Local HTTPS for Development with mkcert — The Right Way (with Express.js)"
date: 2025-10-19
category: "Express.js"
cover: /assets/images/blog/mkcert.webp
medium: https://medium.com/@khawaja.muhammad.mushood/setting-up-local-https-for-development-with-mkcert-the-right-way-with-express-js-759c43bfe382
---

I was working on a project where we were using local development server and often face this scary red browser warning:

> “Your connection is not private”

We always just ignore it and kept using plain `http://localhost:3000` — until the day our API refuses to work because it _requires HTTPS_.

I’ll show you the right and simple way to set up HTTPS locally using [**mkcert**](https://github.com/FiloSottile/mkcert) and **Express.js**, so you guys don’t have to go through the hassles which I Faced and you can even share the same certificate with your **frontend.**

For this blog I’ll use macOS, but if you are using other operating system you change the commands to your specific OS and you will be good to go.

> Step 1: Install mkcert

```bash
brew install mkcert
brew install nss # For Firefox
mkcert -install
```

> [mkcert](https://github.com/FiloSottile/mkcert) is a small tool that creates trusted local SSL certificates.  
>  It sets up a local Certificate Authority (CA) that your computer and browsers actually trust

> Step 2: Generate Certificates for Localhost — Inside your backend project, create a folder named `certs`:

```bash
mkdir certs
cd certs
```

> Then run:

```bash
mkcert -cert-file localhost.pem -key-file localhost-key.pem localhost 127.0.0.1
```

> You’ll now have:

```plaintext
certs/
  ├── localhost.pem          # Certificate
  └── localhost-key.pem      # Private key
```

> These are your trusted local SSL certificates — we can use them in both backend and frontend.

> Step 3: Create an Basic HTTPS Server with Express.js

```javascript
import fs from "fs";
import https from "https";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Load SSL certificates
const key = fs.readFileSync(path.join(__dirname, "certs/localhost-key.pem"));
const cert = fs.readFileSync(path.join(__dirname, "certs/localhost.pem"));

// Example route
app.get("/", (req, res) => {
  res.send("🔒 Hello HTTPS! Your Express app is now secure locally.");
});

// Create HTTPS server
https.createServer({ key, cert }, app).listen(3000, () => {
  console.log("✅ HTTPS Server running at https://localhost:3000");
});
```

```bash
node server.js
```

Our local Express app is now secure with HTTPS, _no browser warnings._

Happy Coding.
