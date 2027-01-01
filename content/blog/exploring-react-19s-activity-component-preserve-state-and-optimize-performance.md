---
title: "The Ultimate Guide to React 19.2 <Activity>: Master Selective Unmounting & State Preservation"
date: 2025-11-23
category: "React"
cover: /assets/images/blog/5bd66e44a0df.webp
medium: https://medium.com/@khawaja.muhammad.mushood/exploring-react-19s-activity-component-preserve-state-and-optimize-performance-5bd66e44a0df
---

React has been mine favourite and of many other developers for building modern, dynamic UI’s. And now with React 19, `<Activity>`Component. It introduces a better way to handle visibility, state preservation, and background rendering, solving common problems that many developers face with conditional rendering.

Problem that `<Activity>` solves.

> When we use conditional rendering to hide or show a component, hiding the component removes it from the DOM, and showing it again mounts it back into the DOM. Any state inside the component is lost when it is hidden.

Why `<Activity>` ?

> When visible it is fully active, shown to user and updated and when hidden it is kept in background and inactive without losing state. This helps us multiple scenario’s like when we use dialog or modals when hidden they presist their state and when again visible user can continue their flow from where they left this helps enchacing user experience

![The Ultimate Guide to React 19.2 <Activity>: Master Selective Unmounting & State Preservation](/assets/images/blog/exploring-react-19s-activity-component-preserve-state-and-optimize-performance/1.webp)

**How it works:**

-   If `isVisible` is `true`, `<Page>` is shown normally.
-   If `isVisible` is `false`, `<Page>` becomes hidden but can remain mounted in memory, preserving its state.

**State Preservation Example**

1.  **Conditional Rendering (State is lost)**

![The Ultimate Guide to React 19.2 <Activity>: Master Selective Unmounting & State Preservation](/assets/images/blog/exploring-react-19s-activity-component-preserve-state-and-optimize-performance/2.webp)

**Behavior:**

1.  Click **Increment** → Count goes 1, 2, 3…
2.  Toggle Counter OFF → Component is unmounted
3.  Toggle Counter ON → Count **resets** to 0

**Why:** Conditional rendering unmounts the component, losing its state.

**2\. Using** `<Activity>` **(State is preserved)**

![The Ultimate Guide to React 19.2 <Activity>: Master Selective Unmounting & State Preservation](/assets/images/blog/exploring-react-19s-activity-component-preserve-state-and-optimize-performance/3.webp)

**Behavior:**

1.  Click **Increment** → Count goes 1, 2, 3…
2.  Toggle Counter OFF → Counter becomes hidden, **state preserved**
3.  Toggle Counter ON → Counter appears with previous count intact

**Why:** `<Activity>` keeps the component mounted in the background, preserving state without extra effort.

**Considerations**

-   **Memory Usage:** Keeping many hidden activities alive consumes memory.
-   **Mental Model:** Developers need to think in terms of “active vs hidden but mounted.”
-   **Complexity:** Overusing `<Activity>` may complicate component trees.
