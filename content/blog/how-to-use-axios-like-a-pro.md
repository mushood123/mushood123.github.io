---
title: "Stop Using Axios Wrong: Best Practices Every Developer Should Know"
date: 2025-12-21
category: "Axios"
medium: https://medium.com/@khawaja.muhammad.mushood/how-to-use-axios-like-a-pro-1b76e8bda010
---

I was reviewing a junior dev’s code, I noticed a pattern that comes up **far too often**.

Axios was being used for API calls — but for _every single request_, a new Axios instance was created, and the auth token was manually added again and again.

It worked.  
But it was difficult to maintain as application scale.

That moment sparked this post.

I’ll show you how to use Axios the _right_ way — with a cleaner structure, reusable instances, better token handling, and patterns that actually scale as your application grows.

If you want your API layer to look professional (and save your future self a lot of pain), keep reading.

---

## What You’ll Achieve After This

By the end of this, you’ll have a **single source of truth** for API communication, including:

-   Request & response interceptors
-   Reusable API methods (`get`, `post`, `put`, `patch`, `delete`)
-   Centralized and consistent error handling
-   Full request customization (headers, params, abort signals, etc.)

---

## Creating an Axios Instance

Instantiating a new Axios instance for every API call, we create **one global instance** with shared configuration.

```javascript
import axios from 'axios';

const TIME_OUT = import.meta.env.VITE_AXIOS_TIME_OUT;
if (!TIME_OUT) throw new Error('Axios timeout is not defined in .env file');

const axiosInstance = axios.create({
  baseURL: import.meta.env.VITE_BACKEND_URL,
  timeout: TIME_OUT,
  headers: {
    'Content-Type': 'application/json',
  },
});
```

## Why this matters

-   One place to configure `baseURL`, `timeout` and `headers`
-   No repeated setup across files
-   Cleaner, more maintainable code

Every API request now automatically has this configuration.

---

## Request Interceptors

Request interceptors allow you to modify requests **before they hit the network**.

```javascript
axiosInstance.interceptors.request.use(
  (config) => {
    config.withCredentials = true;
    return config;
  },
  (error) => Promise.reject(error)
);
```

> This ensures cookies or credentials are included with _every_ request — without repeating logic in each API call.

---

## Response Interceptors

Response interceptors are perfect for **global error handling**, especially authentication issues.

```javascript
axiosInstance.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    if (status === 401) {
          localStorage.removeItem('isLoggedIn');
          localStorage.removeItem('user');
          const unauthorizedError =
            error?.response?.data?.message ?? 'Session expired or unauthorized';
          return Promise.reject(unauthorizedError);
        }
        return Promise.reject(error);
      }
);
```

## What this gives you

-   Centralized auth failure handling
-   Cleaner components (no repeated `401` checks)
-   One predictable error flow across the app

This code runs **before the response reaches your components**, keeping business logic where it belongs.

---

## Centralizing API Endpoints

Hardcoding URLs throughout your app is a maintenance nightmare.

Instead, centralize them:

```typescript
export const END_POINTS = {
  SIGN_IN: '/auth/login',
  SIGN_UP: '/auth/register',
  LOG_OUT: '/logout',
};
```

When an endpoint changes, you update it **once** — not across dozens of files.

---

## Reusable API Clients

Now let’s wrap Axios methods into reusable helpers.

## GET

```typescript
export const get = async (
  url: string,
  params = {},
  config?: AxiosRequestConfig
) => {
  try {
    const res = await axiosInstance.get(url, { params, ...config });
    return res.data;
  } catch (error) {
    throw error;
  }
};
```

## POST

```typescript
export const post = async (
  url: string,
  data = {},
  config?: AxiosRequestConfig
) => {
  try {
    const res = await axiosInstance.post(url, data, config);
    return res.data;
  } catch (error) {
    throw error;
  }
};
```

## PUT

```typescript
export const put = async (
  url: string,
  data = {},
  config?: AxiosRequestConfig
) => {
  try {
    const res = await axiosInstance.put(url, data, config);
    return res.data;
  } catch (error) {
    throw error;
  }
};
```

## PATCH

```typescript
export const patch = async (
  url: string,
  data = {},
  config?: AxiosRequestConfig
) => {
  try {
    const res = await axiosInstance.patch(url, data, config);
    return res.data;
  } catch (error) {
    throw error;
  }
};
```

## DELETE

```typescript
export const del = async (
  url: string,
  config?: AxiosRequestConfig
) => {
  try {
    const res = await axiosInstance.delete(url, config);
    return res.data;
  } catch (error) {
    throw error;
  }
};
```

These helpers:

-   Eliminate duplication
-   Enforce consistent behavior
-   Keep API logic out of UI components

---

## Final Architecture Overview

A clean and scalable structure:

```plaintext
/api
 ├── axiosInstance.ts
 ├── apiClient.ts
 ├── endpoint.tsz
```

---

## Final Thoughts

If you’re still creating Axios instances per request, it’s time to stop.

A centralized Axios setup gives you:

-   Cleaner code
-   Better scalability
-   Easier debugging
-   Happier future teammates (including future you)

Write your API layer once.  
 Reuse it everywhere.

If you found this useful, consider sharing it — someone on your team probably needs it right now.
