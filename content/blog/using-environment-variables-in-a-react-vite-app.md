---
title: "Using Environment Variables in a React Vite App"
date: 2025-10-01
category: "Best Practices"
cover: /assets/images/blog/env.webp
medium: https://medium.com/@khawaja.muhammad.mushood/using-environment-variables-in-a-react-vite-app-8d8515eef755
---

Nowadays, with modern web applications, you’ll frequently want to store API keys, secrets and other configuration values that don’t belong in your source code. That’s where **_environment variables_** come in.

Well, if you’re using **_Vite_** (_React Framework_), it’s straightforward to deal with environment variables — but there are a few ground rules that you’ve got to be aware of. In this article, I will demonstrate how to set environment variables up and use them in a **React + Vite** app.

## Why We Use Environment Variables?

-   **Security**: You don’t want sensitive keys like API Key, Database Connection Url, hardcoded in your codebase.
-   **Flexibility**: Different environments (development, staging, production) often need different configurations.
-   **Maintainability**: Environment-specific values are kept separate from your code.

## Creating Your Own Environment Variables

Only variables prefixed with `VITE_` are exposed to your frontend code.

![Using Environment Variables in a React Vite App](/assets/images/blog/using-environment-variables-in-a-react-vite-app/1.webp)

Now inside your React components

![Using Environment Variables in a React Vite App](/assets/images/blog/using-environment-variables-in-a-react-vite-app/2.webp)

`DB_PASSWORD` won’t be accessible because it doesn’t start with `VITE_`:

![Using Environment Variables in a React Vite App](/assets/images/blog/using-environment-variables-in-a-react-vite-app/3.webp)

## Environment-Specific `.env` Files

Vite also supports multiple `.env` files for different environments:

-   `.env` → Default for all cases
-   `.env.development` → Loaded when running `npm run dev`
-   `.env.production` → Loaded when running `npm run build`

.**env.development**

![Using Environment Variables in a React Vite App](/assets/images/blog/using-environment-variables-in-a-react-vite-app/4.webp)

**.env.production**

![Using Environment Variables in a React Vite App](/assets/images/blog/using-environment-variables-in-a-react-vite-app/5.webp)

## Best Practices

-   Always prefix variables with `VITE_` if they need to be accessed in frontend code.
-   Add `.env`,`.env.development` and `.env.production` to `.gitignore` so you don’t commit secrets.
-   Remember: env variables are **injected at build time**, not runtime
