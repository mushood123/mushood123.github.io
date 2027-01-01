---
title: "How to Deploy a Node.js Backend the Correct Way with Nginx + PM2 on Any VPS"
date: 2026-05-22
category: "DevOps"
cover: /assets/images/blog/b8051193f90a.webp
medium: https://medium.com/@khawaja.muhammad.mushood/how-to-deploy-a-node-js-backend-the-correct-way-with-nginx-pm2-on-any-vps-b8051193f90a
---

Deploying a Node.js backend is easy until you do it in production on a real VPS server.

![How to Deploy a Node.js Backend the Correct Way with Nginx + PM2 on Any VPS](/assets/images/blog/how-to-deploy-a-node-js-backend-the-correct-way-with-nginx-pm2-on-any-vps/1.webp)

Locally everything seems to work nicely:

```bash
npm start
```

API launches, it is able to connect to the database, Postman returns the correct response, and you feel happy.

Then you move your project to a server and immediately notice a few things that you need to take care of.

What if the server goes down? Will the app restart after that? Should users communicate via port `5000` of your server directly? How is SSL managed? How about logs? And how should you restart the app if necessary?

This is where people mess things up during their first production deployments.

First, they try this on their server:

```bash
node server.js
```

This approach is fine if you want to do a quick test, but this is not what you want in production.

If the SSH session ends, the process may stop executing.

In case of a crash or server reboot, the process will never start automatically.

Thus, you need to use some other technologies to deploy your app the right way.

To be exact, you need the following:

-   PM2 to run and control your Node.js process on the server.
-   Nginx to receive all incoming traffic and redirect it to your backend app.

Let us set up the environment.

We will deploy a Node.js backend with Nginx and PM2 in our example. The instructions below work on any Ubuntu-based server.

AWS EC2, DigitalOcean, Hetzner, Azure, Contabo, Linode, and similar cloud platforms are all good options.

---

## What We Will Do

The result will look like this:

```plaintext
Internet
  |
  v
Nginx on ports 80 and 443
  |
  v
Node.js on localhost:5000
  |
  v
PM2 process manager
```

The important thing here is:

Users should not talk to your Node.js backend app directly!

They should reach the app from their browsers or mobile apps by going to your domain.

Nginx will receive the request, parse it (as HTTP or HTTPS), and forward to the app.

So instead of exposing this directly:

```plaintext
http://your-server-ip:5000
```

Your app will be available here:

```plaintext
https://your-domain.com
```

And yes, this one single difference is important in many ways.

---

## Step #1: Connect to Your Server

First, you need to connect to your server via SSH.

If your server is configured for the `root` user:

```bash
ssh root@your-server-ip
```

If your server was configured with an `ubuntu` user:

```bash
ssh ubuntu@your-server-ip
```

Replace `your-server-ip` with your real VPS IP address.

---

## Step #2: Update Your Server

Update the package list of your VPS:

```bash
sudo apt update && sudo apt upgrade -y
```

Yes, another boring step, but this is needed to make sure your server is up-to-date.

---

## Step #3: Install Node.js

Next step: install Node.js on the server.

Depending on the version of your app, consider using Node.js v20:

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install nodejs -y
```

Verify the installation:

```bash
node -v
npm -v
```

---

## Step #4: Clone Your Backend Project

Now let us upload the backend code from your computer to the server.

Since we have a Git repository, use Git:

```bash
git clone https://github.com/your-username/your-backend-repo.git
```

Change directory to your project:

```bash
cd your-backend-repo
```

Install all project dependencies:

```bash
npm install
```

If your app uses environment variables, create a `.env` file:

```bash
nano .env
```

Example content:

```ini
PORT=5000
DATABASE_URL=your_database_url
JWT_SECRET=your_secret_key
NODE_ENV=production
```

Put your own production credentials here.

Remember not to commit this file to Git:

```plaintext
.gitignore
.env
```

---

## Step #5: Check if the App Runs Without PM2

Now it is a good time to launch your backend once outside of PM2.

If your project has a start script:

```bash
npm start
```

Otherwise, you probably have a custom entry file (`server.js`):

```bash
node server.js
```

Here you only check whether the app can start in production.

There might be various reasons why it does not work.

-   Missing environment variables.
-   Incorrect database URL.
-   Database connection failure.
-   Uninstalled dependencies.

When the backend starts successfully, just exit it:

```plaintext
CTRL+C
```

---

## Step #6: Install and Start PM2

PM2 is a powerful process manager for Node.js applications.

It will take responsibility of launching and keeping the backend running.

Install PM2 globally:

```bash
sudo npm install pm2 -g
```

Launch your project:

```bash
pm2 start server.js --name backend-api
```

Or if your project uses a start script:

```bash
pm2 start npm --name backend-api -- start
```

Check whether the process is running:

```bash
pm2 list
```

This time your process should appear in the list.

---

## Step #7: Save PM2 Process

Now you do not have to manually launch your project each time you restart your server.

But this can be done automatically.

Run:

```bash
pm2 startup
```

You will see some instructions from PM2.

Copy that command and execute it:

```bash
sudo ...
```

And after that:

```bash
pm2 save
```

---

## Step #8: Install Nginx

So far, your project is running, but it listens for incoming connections on port `5000`.

It would be better if users did not connect to it this way because:

-   SSL should be handled by some special tools.
-   You could expose additional routes to different subdomains via Nginx.
-   You can easily configure HTTPS via Certbot.
-   And you can use PM2 with Nginx together easily.

That is why we install and configure Nginx now.

Install Nginx:

```bash
sudo apt install nginx -y
```

Launch it:

```bash
sudo systemctl start nginx
```

Make it launch on startup:

```bash
sudo systemctl enable nginx
```

Check the status of Nginx:

```bash
sudo systemctl status nginx
```

---

## Step #9: Configure Nginx

Create a new config file in Nginx:

```bash
sudo nano /etc/nginx/sites-available/backend
```

And paste this config:

```nginx
server {
    listen 80;
    server_name your-domain.com www.your-domain.com;
```

```nginx
location / {
        proxy_pass http://localhost:5000;
        proxy_http_version 1.1;
```

```nginx
proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
```

```nginx
proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

And replace `your-domain.com` with your real domain.

This means that the server will handle the HTTP traffic coming to that specific domain.

The traffic will be forwarded to the Node.js app listening to `localhost:5000`.

Activate this new config by linking it:

```bash
sudo ln -s /etc/nginx/sites-available/backend /etc/nginx/sites-enabled/
```

Test the Nginx config:

```bash
sudo nginx -t
```

If there are no errors, then restart Nginx to apply the changes:

```bash
sudo systemctl restart nginx
```

---

## Step #10: Set Up the Firewall

Assuming you use UFW, you need to allow incoming connections to your server.

Allow HTTP and SSH to the server:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

This allows the following traffic:

-   SSH connections.
-   HTTP connections on port `80`.
-   HTTPS connections on port `443`.

Note that you explicitly do not allow port `5000` here!

---

## Step #11: Secure Your Backend with Certbot

There is little to no point in leaving a Node.js app unprotected by SSL.

Let us install Certbot:

```bash
sudo apt install certbot python3-certbot-nginx -y
```

Generate the SSL certificate:

```bash
sudo certbot --nginx -d your-domain.com -d www.your-domain.com
```

Certbot will prompt some questions.

It will automatically update your Nginx config and secure your app.

---

## Some Useful PM2 Commands

Here are some useful PM2 commands:

-   Check processes:

```bash
pm2 list
```

-   Restart your app:

```bash
pm2 restart backend-api #change backend-api with your app name
```

-   Stop your app:

```bash
pm2 stop backend-api #change backend-api with your app name
```

-   Delete an app from PM2:

```bash
pm2 delete backend-api #change backend-api with your app name
```

-   See the logs:

```bash
pm2 logs 
```

-   Open the monitor:

```bash
pm2 monit
```

-   Save the current state of PM2:

```bash
pm2 save
```

Most useful command: `pm2 logs`

---

## Simple Deployment Workflow

After setting things up the first time, future deployments are easy.

Just go to your project and run the following commands:

```bash
cd your-backend-repo
git pull
npm install
pm2 restart backend-api
```

And this is what your workflow will look like.

---

## Why PM2 and Nginx Instead of Exposing Node.js Port?

Why do not simply use Node.js to manage the traffic?

There are several reasons for that:

-   SSL is complicated to set up for a Node.js server.
-   You have an opportunity to configure Nginx for multiple subdomains.
-   PM2 is easier to configure than Node.js for this particular task.
-   In the future, you might need more functionality in the Nginx config.

---

## Tips for Deploying Node.js Apps in Production

-   Always use env variables for sensitive information:

```javascript
process.env.JWT_SECRET
```

-   And do not store it this way:

```javascript
const jwtSecret = "your_secret_here";
```

-   Only ports 80, 443, and SSH can be opened in production.
-   Check the logs whenever something went wrong.

```bash
pm2 logs
```

-   Remember to restart the process after deploying a new version.

```bash
pm2 restart backend-api
```

---

## Summary

Deployment is not only about starting the app successfully.

Your backend should run safely even after crashes or server shutdowns.

It should be encrypted and not exposed to the web unnecessarily.

It should produce and save the logs somewhere.

This is why a combination of PM2 and Nginx suits this task perfectly.
