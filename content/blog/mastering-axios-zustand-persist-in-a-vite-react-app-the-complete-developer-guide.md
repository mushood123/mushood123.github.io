---
title: "Mastering Axios + Zustand + Persist in a Vite + React App — The Complete Developer Guide"
date: 2025-10-07
category: "React"
excerpt: "I usually found myself calling the same API endpoint multiple times — just to display data in different places? It’s slow and bad approach."
cover: /assets/images/blog/zustand.webp
medium: https://medium.com/@khawaja.muhammad.mushood/mastering-axios-zustand-persist-in-a-vite-react-app-the-complete-developer-guide-679ee875e685
---

I usually found myself calling the same API endpoint multiple times — just to display data in different places? It’s slow and bad approach.

In one of my recent projects, Idiscover a simple yet powerful structure to fix that. It has a bit of boilerplate, but in return, I get more optimized and scalable solution.

This setup combines **Axios**, **Zustand**, and **Zustand’s Persist middleware** — a minimal stack that handles API fetching, global state, and local caching all at once.

In this article, I’ll walk you through a **Vite + React** app that:

-   API request with **Axios**
-   store managment using **Zustand**
-   Persists the state with **Zustand Persist**

By the end, you’ll not only know how to implement this setup — you’ll understand why it works so efficiently.

> Create a React App with Vite

```bash
npm create vite@latest axios-zustand-demo -- --template react
cd axios-zustand-demo
npm install
npm install axios zustand zustand/middleware
```

> Now run it

```bash
npm run dev
```

Open `http://localhost:5173` — you should see the default Vite React starter page.

> Configure Axios

```javascript
import axios from 'axios';

const api = axios.create({
  baseURL: 'https://jsonplaceholder.typicode.com',
  headers: {
    'Content-Type': 'application/json',
  },
});

export default api;
```

Created _Axios_ instance so that I don’t have to set headers and base url everytime I call any api.

> Create a Zustand Store with Persist

```javascript
import { create } from 'zustand';
import { persist, devtools } from 'zustand/middleware';
import api from '../api/axios';

// Define the Zustand store
export const usePostStore = create(
  devtools(
    persist(
      (set) => ({
        posts: [],
        loading: false,
        error: null,

        // Fetch posts from API
        fetchPosts: async () => {
          set({ loading: true, error: null });
          try {
            const response = await api.get('/posts');
            set({ posts: response.data, loading: false });
          } catch (error) {
            set({ error: error.message, loading: false });
          }
        },

        // Clear stored posts
        clearPosts: () => set({ posts: [] }),
      }),
      {
        name: 'post-storage', // Key name in localStorage
      }
    )
  )
);
```

-   `create()` initializes the Zustand store.
-   `persist()` automatically saves the state to `localStorage`.
-   `devtools()` lets you debug with Redux DevTools.
-   `fetchPosts()` uses Axios to retrieve posts.
-   `clearPosts()` resets the store manually.

Now, even if the user reloads the browser, the posts remain saved — no need to re-fetch unless desired.

> Use Zustand Store in React Components

```javascript
import React, { useEffect } from 'react';
import { usePostStore } from './store/postStore';
import './App.css';

function App() {
  const { posts, loading, error, fetchPosts, clearPosts } = usePostStore();

  useEffect(() => {
    if (posts.length === 0) {
      fetchPosts();
    }
  }, [fetchPosts, posts]);

  if (loading) return <p style={{ padding: '2rem' }}>Loading posts...</p>;
  if (error) return <p style={{ padding: '2rem', color: 'red' }}>Error: {error}</p>;

  return (
    <div style={{ padding: '2rem' }}>
      <h1>📚 Posts from API (Axios + Zustand + Persist)</h1>
      <button onClick={clearPosts}>
        Clear Stored Posts
      </button>
      <hr />
      {posts.slice(0, 5).map((post) => (
        <div>
          <h3>{post.title}</h3>
          <p>{post.body}</p>
        </div>
      ))}
    </div>
  );
}

export default App;
```

-   The `usePostStore()` hook connects the React component to our global state.
-   On first render, if `posts` is empty, we fetch them from the API.
-   Thanks to `persist()`, if you refresh the page, Zustand rehydrates the posts from `localStorage`.
-   The `clearPost` button demonstrates how you can manually clear persisted state.
