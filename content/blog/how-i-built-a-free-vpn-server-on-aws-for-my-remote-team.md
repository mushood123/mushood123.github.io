---
title: "How I Built a Free VPN Server on AWS for My Remote Team"
date: 2026-05-15
category: "VPN"
cover: /assets/images/blog/304a16f4de6d.webp
medium: https://medium.com/@khawaja.muhammad.mushood/how-i-built-a-free-vpn-server-on-aws-for-my-remote-team-304a16f4de6d
---

![How I Built a Free VPN Server on AWS for My Remote Team](/assets/images/blog/how-i-built-a-free-vpn-server-on-aws-for-my-remote-team/1.webp)

So yesterday, one of my teammates messaged me late at night:

> _“I can’t access the database from the hotel WiFi.”_

At first, it looks like another random network issue. I’ve been there: hotel WiFi blocking SSH, Airport networks behaving strangely, corporate firewalls treating developer tools like malware.

But this time, the problem was bigger.

Our client had correctly locked down their infrastructure behind IP whitelisting. Their RDS database, internal APIs, and Redis clusters were only accessible from approved IP addresses.

That is great for security.

Not so great when your team is remote and everyone is connecting from different places.

One developer is at home. Another is traveling. Someone is working from hotel. Every person has a different public IP, and some of those IPs change constantly.

We needed one shared static IP that the whole team could use.

So I setup a small OpenVPN server on AWS EC2.

It cost $0, Thanks AWS free tier, took about two hours to set up, and gave the whole team one IP address we could safely whitelist.

Here is the simplified version of how it works.

## The Problem With Remote Teams and IP Whitelisting

IP whitelisting is a common way to protect internal systems.

You only allow traffic from trusted IP addresses, and everything else is blocked.

That works well when everyone is in an office.

It gets messy when your team is mostly remote.

You could ask every developer to get a static IP from their ISP, but that gets expensive and annoying fast. You could use a commercial VPN, but most of them rotate IP addresses, which makes whitelisting unreliable.

The better option is to run your own VPN server.

Everyone connects to that VPN, and all traffic appears to come from one static server IP.

That one IP is what you whitelist.

## Why I Used OpenVPN

WireGuard is faster and more modern, but OpenVPN has one big advantage: it supports both UDP and TCP.

That matters because some hotel, airport, and office networks block UDP traffic. If UDP doesn’t work, OpenVPN can switch to TCP.

It may not be the fastest option, but it is reliable.

And when someone needs to push a fix from a bad network at 2 AM, reliability matters more than speed.

## What You Need

You only need a few things:

An AWS account, basic comfort with SSH, and around 30 to 60 minutes if you follow the steps carefully.

The free-tier EC2 instance is enough for a small team. A `t2.micro` can comfortably handle light VPN usage like SSH, database access, API testing, and admin dashboards.

This setup is not meant for streaming, torrenting, or routing all personal traffic through AWS. It is for secure access to work infrastructure.

## Step 1: Launch an EC2 Instance

In AWS, create a new EC2 instance.

Choose Ubuntu Server as the operating system and choose a free-tier instance type like `t2.micro`.

Make sure the instance gets a public IPv4 address.

For the security group, open:

```plaintext
22     SSH      Your IP only
1194   UDP      Anywhere
1194   TCP      Anywhere
```

Port `1194` is the default OpenVPN port.

Keeping SSH restricted to your own IP is important. You do not want the whole internet trying to log in to your server.

Once the instance is running, copy its public IPv4 address. This will become the IP your team uses later.

## Step 2: SSH Into the Server

From your local machine, connect to the instance:

```bash
chmod 400 ~/Downloads/openvpn-key.pem
ssh -i ~/Downloads/openvpn-key.pem ubuntu@YOUR_SERVER_IP
```

Then update the server:

```bash
sudo apt update && sudo apt upgrade -y
```

AWS Ubuntu instances usually use SSH keys by default, which is good. Avoid enabling password login on a public server unless you really know what you are doing.

## Step 3: Install OpenVPN

Instead of manually configuring certificates, routing, and firewall rules, I used the popular `angristan/openvpn-install` script.

On the server, run:

```bash
curl -O https://raw.githubusercontent.com/angristan/openvpn-install/master/openvpn-install.sh
chmod +x openvpn-install.sh
sudo ./openvpn-install.sh
```

The script will ask a few questions.

For a basic setup, choose:

```plaintext
Protocol: UDP
Port: 1194
DNS: System resolvers
Compression: No
Custom encryption: No
```

Then give your first client a name, like:

```plaintext
admin
```

When the script finishes, it creates an `.ovpn` file. That file is what your laptop or phone uses to connect to the VPN.

---

## Step 4: Download the VPN Config File

From your local machine, copy the `.ovpn` file:

```bash
scp -i ~/Downloads/openvpn-key.pem ubuntu@YOUR_SERVER_IP:/home/ubuntu/admin.ovpn ~/Downloads/
```

Now install an OpenVPN client.

For Mac, Tunnelblick works well.  
For Windows, use OpenVPN GUI.  
For iOS and Android, use OpenVPN Connect.

Import the `.ovpn` file, connect, and then check your public IP:

```bash
curl ifconfig.me
```

You should see your AWS server’s public IP.

That means your traffic is now routing through the VPN.

---

## Step 5: Add Team Members

Each person should get their own VPN certificate.

Do not share one `.ovpn` file across the whole team.

To create another user, SSH into the server again and run:

```bash
sudo ./openvpn-install.sh
```

Choose:

```plaintext
1) Add a new client
```

Give the client a name, such as:

```plaintext
sarah
mike
john
```

This creates a new `.ovpn` file for each person.

This is useful because if someone leaves the team or loses their laptop, you can revoke only their access without affecting everyone else.

To remove someone, run the script again and choose:

```plaintext
2) Revoke an existing client
```

## Watch Out for AWS Costs

This can be free under the AWS free tier, but only if you stay within the limits.

The main things to watch are EC2 hours, storage, and outbound data transfer.

A single `t2.micro` running all month usually fits within the free tier. But if you launch multiple instances or route heavy traffic through the VPN, you may get charged.

The biggest mistake is using this VPN like a personal privacy VPN.

Do not stream Netflix through it.  
Do not download huge files through it.  
Do not run random personal traffic through it all day.

Use it for work access.

For most small teams, the cost after the free tier is still low, often around a few dollars per month.

## What This Setup Gives You

By the end, you have:

A shared static IP for your team.  
A VPN server you control.  
Separate access files for each developer.  
A simple way to revoke access.  
A much cleaner IP whitelisting setup.  
A low-cost alternative to managed VPN services.

It is not fancy, but it solves a very real problem.

For small remote teams, this setup is often more than enough.
