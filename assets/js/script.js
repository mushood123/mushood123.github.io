"use strict";

// theme preference
const THEME_STORAGE_KEY = "themePreference";
const themeMediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
const themeButtons = document.querySelectorAll("[data-theme-option]");
const themeColorMeta = document.querySelector('meta[name="theme-color"]');

const getStoredThemePreference = function () {
  try {
    const preference = localStorage.getItem(THEME_STORAGE_KEY);
    return ["system", "light", "dark"].includes(preference)
      ? preference
      : "system";
  } catch (error) {
    return "system";
  }
};

const storeThemePreference = function (preference) {
  try {
    if (preference === "system") {
      localStorage.setItem(THEME_STORAGE_KEY, "system");
    } else {
      localStorage.setItem(THEME_STORAGE_KEY, preference);
    }
  } catch (error) {
    // Ignore storage failures so the visible theme control still works.
  }
};

const getResolvedTheme = function (preference) {
  if (preference === "light" || preference === "dark") return preference;
  return themeMediaQuery.matches ? "dark" : "light";
};

const applyThemePreference = function (preference) {
  const resolvedTheme = getResolvedTheme(preference);

  if (preference === "light" || preference === "dark") {
    document.documentElement.dataset.theme = preference;
  } else {
    document.documentElement.removeAttribute("data-theme");
  }

  document.documentElement.dataset.activeTheme = resolvedTheme;

  if (themeColorMeta) {
    themeColorMeta.setAttribute(
      "content",
      resolvedTheme === "dark" ? "#100F0E" : "#F8F6F2",
    );
  }

  for (let i = 0; i < themeButtons.length; i++) {
    const isActive = themeButtons[i].dataset.themeOption === preference;
    themeButtons[i].classList.toggle("active", isActive);
    themeButtons[i].setAttribute("aria-pressed", String(isActive));
  }
};

let currentThemePreference = getStoredThemePreference();
applyThemePreference(currentThemePreference);

for (let i = 0; i < themeButtons.length; i++) {
  themeButtons[i].addEventListener("click", function () {
    currentThemePreference = this.dataset.themeOption;
    storeThemePreference(currentThemePreference);
    applyThemePreference(currentThemePreference);
  });
}

const handleSystemThemeChange = function () {
  if (currentThemePreference === "system") {
    applyThemePreference(currentThemePreference);
  }
};

if (themeMediaQuery.addEventListener) {
  themeMediaQuery.addEventListener("change", handleSystemThemeChange);
} else {
  themeMediaQuery.addListener(handleSystemThemeChange);
}

// element toggle function
const elementToggleFunc = function (elem) {
  elem.classList.toggle("active");
};

// sidebar variables
const sidebar = document.querySelector("[data-sidebar]");
const sidebarBtn = document.querySelector("[data-sidebar-btn]");
const sidebarBtnLabel = document.querySelector("[data-sidebar-btn-label]");

// sidebar toggle functionality for mobile
sidebarBtn.addEventListener("click", function () {
  elementToggleFunc(sidebar);

  // read the state back from the class, which is the single source of truth.
  // The visible text only shows from 580px up; below that the aria-label is the
  // button's only name, so both are kept in step.
  const isExpanded = sidebar.classList.contains("active");
  const label = isExpanded ? "Hide Contacts" : "Show Contacts";
  sidebarBtn.setAttribute("aria-expanded", String(isExpanded));
  sidebarBtn.setAttribute("aria-label", label);
  sidebarBtnLabel.textContent = label;
});

// custom select variables
const select = document.querySelector("[data-select]");
const selectItems = document.querySelectorAll("[data-select-item]");
const selectValue = document.querySelector("[data-selecct-value]");
const filterBtn = document.querySelectorAll("[data-filter-btn]");

const selectBox = select.closest(".filter-select-box");

// the .active class drives the list's visibility, aria-expanded mirrors it
const setSelectOpen = function (isOpen) {
  select.classList.toggle("active", isOpen);
  select.setAttribute("aria-expanded", String(isOpen));
};

select.addEventListener("click", function () {
  setSelectOpen(!select.classList.contains("active"));
});

// add event in all select items
for (let i = 0; i < selectItems.length; i++) {
  selectItems[i].addEventListener("click", function () {
    setSelectOpen(false);
    // the item is hidden along with the list, so hand focus back to the trigger
    select.focus();
    setCategory(this.innerText);
  });
}

// Esc closes an open list, unless focus is somewhere else that owns Esc (the
// chat panel). Focus on <body> counts as ours: a mouse click on a button does
// not focus it in Safari.
document.addEventListener("keydown", function (event) {
  if (event.key !== "Escape" || !select.classList.contains("active")) return;

  const active = document.activeElement;
  if (selectBox.contains(active) || active === document.body) {
    // mark the key as handled so the chat panel's Esc handler leaves it alone:
    // one Esc closes one layer
    event.preventDefault();
    setSelectOpen(false);
    select.focus();
  }
});

// Tabbing (or Shift+Tabbing) out of the box closes the list, so it can't be
// left open with no key that dismisses it. relatedTarget is the element gaining
// focus: null for a click on the list's padding, or in Safari, where a mouse
// click doesn't focus a button, so those never count as leaving.
selectBox.addEventListener("focusout", function (event) {
  if (event.relatedTarget && !selectBox.contains(event.relatedTarget)) {
    setSelectOpen(false);
  }
});

// Back/Forward changes the section without a click, so close the list there too
window.addEventListener("hashchange", function () {
  setSelectOpen(false);
});

// a click anywhere outside the dropdown closes it; focus stays where the
// visitor clicked
document.addEventListener("click", function (event) {
  if (!selectBox.contains(event.target)) {
    setSelectOpen(false);
  }
});

// filter variables
const filterItems = document.querySelectorAll("[data-filter-item]");

const filterFunc = function (selectedValue) {
  for (let i = 0; i < filterItems.length; i++) {
    if (selectedValue === "all") {
      filterItems[i].classList.add("active");
    } else if (selectedValue === filterItems[i].dataset.category) {
      filterItems[i].classList.add("active");
    } else {
      filterItems[i].classList.remove("active");
    }
  }
};

// The selected category is one piece of state shown by two controls (the button
// bar from 768px up, the dropdown below), and only one of them is visible at a
// time. Every selection goes through here so both always say the same thing.
const setCategory = function (category) {
  const selectedValue = category.trim().toLowerCase();

  filterFunc(selectedValue);

  for (let i = 0; i < filterBtn.length; i++) {
    const isSelected =
      filterBtn[i].textContent.trim().toLowerCase() === selectedValue;
    filterBtn[i].classList.toggle("active", isSelected);
    filterBtn[i].setAttribute("aria-pressed", String(isSelected));
  }

  selectValue.innerText = category.trim();
};

// add event in all filter button items for large screen
for (let i = 0; i < filterBtn.length; i++) {
  filterBtn[i].addEventListener("click", function () {
    setCategory(this.innerText);
  });
}

// contact form variables
const form = document.querySelector("[data-form]");
const formInputs = document.querySelectorAll("[data-form-input]");
const formBtn = document.querySelector("[data-form-btn]");
const formBtnLabel = document.querySelector("[data-form-btn-label]");
const formStatus = document.querySelector("[data-form-status]");

const CONTACT_EMAIL = "khawaja.muhammad.mushood@gmail.com";

// `required` accepts "   ", so flag whitespace-only text as invalid ourselves.
// A custom validity error counts for checkValidity() (button stays disabled)
// and for :user-invalid (the field shows the error style after interaction).
// Empty values are left to `required`; email fields are already stripped.
const checkBlankInput = function (input) {
  const isBlank = input.value !== "" && input.value.trim() === "";
  input.setCustomValidity(isBlank ? "This field can't be blank." : "");
};

// True while a submission is in flight. The button stays disabled for that
// whole time, whatever the visitor types, so a second request can't be sent.
let isFormSending = false;

// The button is enabled only for a valid form and never mid-send. Every change
// to either goes through here so the two can't disagree.
const syncFormBtn = function () {
  formBtn.toggleAttribute("disabled", isFormSending || !form.checkValidity());
};

// add event to all form input field
for (let i = 0; i < formInputs.length; i++) {
  formInputs[i].addEventListener("input", function () {
    checkBlankInput(this);

    // check form validation
    syncFormBtn();
  });
}

const setFormStatus = function (message, state) {
  formStatus.textContent = message;
  formStatus.classList.remove("is-success", "is-error");
  if (state) {
    formStatus.classList.add(state);
  }
};

// Disabling the focused submit button (and resetting the form) drops focus on
// <body>, so keyboard and screen-reader users lose their place. Put it back on
// the given element, unless the visitor has already moved focus somewhere else
// while the request was in flight.
const restoreFocus = function (target) {
  const active = document.activeElement;
  if (active === document.body || active === formBtn) {
    target.focus();
  }
};

// submit over fetch so the page never navigates away from the answer
form.addEventListener("submit", async function (event) {
  event.preventDefault();

  // one request at a time (Enter in a field can still submit mid-send)
  if (isFormSending) return;

  for (let i = 0; i < formInputs.length; i++) {
    checkBlankInput(formInputs[i]);
  }

  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }

  // send the text the visitor meant, without stray leading/trailing spaces
  const formData = new FormData(form);
  for (let i = 0; i < formInputs.length; i++) {
    formData.set(formInputs[i].name, formInputs[i].value.trim());
  }

  isFormSending = true;
  syncFormBtn();
  formBtnLabel.textContent = "Sending";
  setFormStatus("");

  try {
    const response = await fetch(form.action, {
      method: "POST",
      headers: { Accept: "application/json" },
      body: formData,
    });

    if (!response.ok) {
      throw new Error("Form endpoint returned " + response.status);
    }

    form.reset();
    // reset empties the fields but not a custom error set while sending
    for (let i = 0; i < formInputs.length; i++) {
      checkBlankInput(formInputs[i]);
    }
    isFormSending = false;
    syncFormBtn();
    setFormStatus(
      "Message sent. I'll reply within a couple of days.",
      "is-success",
    );
    // the button is disabled again (empty form), so the message takes focus
    restoreFocus(formStatus);
  } catch (error) {
    console.error("Contact form error:", error);
    isFormSending = false;
    syncFormBtn();
    setFormStatus(
      "Couldn't send that. Email me at " + CONTACT_EMAIL + " instead.",
      "is-error",
    );
    // the button is live again for a retry
    restoreFocus(formBtn);
  } finally {
    formBtnLabel.textContent = "Send message";
  }
});

// page navigation variables
const navigationLinks = document.querySelectorAll("[data-nav-link]");
const pages = document.querySelectorAll("[data-page]");
const navbar = document.querySelector("[data-navbar]");

// the About page is the default and keeps the plain title
const baseTitle = document.title;

// Publish the nav bar's real height so the chat button and the page's bottom
// margin can clear it. The bar rewraps on narrow screens and its type scale
// changes at 580px and 768px, so a hard-coded offset drifts out of date.
const setNavHeight = function () {
  document.documentElement.style.setProperty(
    "--nav-h",
    navbar.offsetHeight + "px",
  );
};

setNavHeight();

if (window.ResizeObserver) {
  new ResizeObserver(setNavHeight).observe(navbar);
} else {
  window.addEventListener("resize", setNavHeight);
}

/**
 * Show one section and light up its nav link.
 *
 * Matching is on data-nav-link / data-page, not on the button's innerHTML —
 * the old version compared rendered text and indexed the nav links by page
 * position from a loop variable that shadowed the outer one, so it only ever
 * worked because the two lists happened to be in the same order.
 *
 * Returns false for an unknown name so a junk hash leaves the page alone.
 */
const showPage = function (name) {
  // Confirm the section exists before touching anything. Deactivating first
  // and bailing out afterwards leaves every section hidden, so a hash like
  // #nonsense would render a blank page.
  let matched = false;

  for (let i = 0; i < pages.length; i++) {
    if (pages[i].dataset.page === name) {
      matched = true;
      break;
    }
  }

  if (!matched) return false;

  for (let i = 0; i < pages.length; i++) {
    pages[i].classList.toggle("active", pages[i].dataset.page === name);
  }

  for (let i = 0; i < navigationLinks.length; i++) {
    const isCurrent = navigationLinks[i].dataset.navLink === name;
    navigationLinks[i].classList.toggle("active", isCurrent);

    // expose the current tab to assistive technology, and put the section in
    // the title so a switch is perceivable without sight
    if (isCurrent) {
      navigationLinks[i].setAttribute("aria-current", "page");
      document.title =
        name === "about"
          ? baseTitle
          : navigationLinks[i].textContent.trim() + " | " + baseTitle;
    } else {
      navigationLinks[i].removeAttribute("aria-current");
    }
  }

  return true;
};

// A hand-typed or mangled hash like #%E0%A4%A is not valid percent-encoding and
// makes decodeURIComponent throw; at load that would halt the whole script.
// Treat it like any other unknown hash: no page name. No hash at all (or a bare
// "#") is not unknown, it is the default URL, so it maps to About: Back to the
// entry before the first tab click lands there.
const pageFromHash = function () {
  const raw = window.location.hash.replace(/^#/, "");
  if (raw === "") return "about";

  try {
    return decodeURIComponent(raw).toLowerCase();
  } catch (error) {
    return "";
  }
};

// add event to all nav link
for (let i = 0; i < navigationLinks.length; i++) {
  navigationLinks[i].addEventListener("click", function () {
    // writing the hash drives showPage through the hashchange handler and
    // leaves a history entry, so the back button walks the sections
    window.location.hash = this.dataset.navLink;
  });
}

window.addEventListener("hashchange", function () {
  if (showPage(pageFromHash())) {
    window.scrollTo(0, 0);
  }
});

// honour a deep link like /#resume on first paint
const initialPage = pageFromHash();
if (initialPage) {
  showPage(initialPage);
}

// chat variables
const chatFab = document.getElementById("chatFab");
const chatContainer = document.getElementById("chatContainer");
const chatCloseBtn = document.getElementById("chatCloseBtn");
const chatForm = document.getElementById("chatForm");
const chatInput = document.getElementById("chatInput");
const chatMessages = document.getElementById("chatMessages");
const chatSendBtn = document.getElementById("chatSendBtn");
const chatSuggestions = document.getElementById("chatSuggestions");

const CHAT_API_URL = "https://portfolio-be-qwif.onrender.com/chat";

// toggle chat
function toggleChat() {
  chatFab.classList.toggle("active");
  chatContainer.classList.toggle("active");

  const isOpen = chatContainer.classList.contains("active");
  chatFab.setAttribute("aria-expanded", String(isOpen));
  chatFab.setAttribute(
    "aria-label",
    isOpen ? "Close chat" : "Ask about Mushood's work",
  );

  if (isOpen) {
    // .chat-container.active flips visibility immediately (see the CSS), so the
    // input is focusable right now. preventScroll: the panel is fixed.
    chatInput.focus({ preventScroll: true });
  } else {
    // hand focus back to the trigger rather than dropping it on <body>
    chatFab.focus();
  }
}

chatFab.addEventListener("click", toggleChat);
chatCloseBtn.addEventListener("click", toggleChat);

// Escape closes the panel, the way every other dialog on the web does, unless
// something above it (the category dropdown) already used the key. The panel is
// not modal, so it only answers to Esc while focus is in it, on its button, or
// nowhere (<body>); in the contact form or the nav, Esc is not meant for it and
// closing would also yank focus out of the field the visitor is typing in.
document.addEventListener("keydown", function (event) {
  if (
    event.key !== "Escape" ||
    event.defaultPrevented ||
    !chatContainer.classList.contains("active")
  ) {
    return;
  }

  const active = document.activeElement;
  if (
    chatContainer.contains(active) ||
    active === chatFab ||
    active === document.body
  ) {
    toggleChat();
  }
});

// add message to chat
// textContent, not innerHTML: this renders both the visitor's own input and
// whatever the API returns, so markup in either would otherwise execute.
function addMessage(content, isUser = false) {
  const messageDiv = document.createElement("div");
  messageDiv.className = `chat-message ${isUser ? "user" : "bot"}`;

  const paragraph = document.createElement("p");
  paragraph.textContent = content;
  messageDiv.appendChild(paragraph);

  chatMessages.appendChild(messageDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

// add typing indicator
function addTypingIndicator() {
  const typingDiv = document.createElement("div");
  typingDiv.className = "chat-message bot typing";
  typingDiv.id = "typingIndicator";

  // #chatMessages is a live region, so this text is what a screen reader
  // announces while the reply is pending; the dots are decoration
  const typingLabel = document.createElement("p");
  typingLabel.className = "visually-hidden";
  typingLabel.textContent = "Assistant is typing";
  typingDiv.appendChild(typingLabel);

  for (let i = 0; i < 3; i++) {
    const dot = document.createElement("span");
    dot.setAttribute("aria-hidden", "true");
    typingDiv.appendChild(dot);
  }

  chatMessages.appendChild(typingDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

// remove typing indicator
function removeTypingIndicator() {
  const typingIndicator = document.getElementById("typingIndicator");
  if (typingIndicator) {
    typingIndicator.remove();
  }
}

// send message to API
async function sendMessage(message) {
  try {
    const response = await fetch(CHAT_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ message: message }),
    });

    if (!response.ok) {
      throw new Error("Failed to get response");
    }

    const data = await response.json();
    // a 200 can still carry nothing usable (empty, null, a number, an object);
    // only real text is shown, anything else takes the same fallback as a failure
    if (
      !data ||
      typeof data.response !== "string" ||
      data.response.trim() === ""
    ) {
      throw new Error("Chat API returned no reply text");
    }
    return data.response;
  } catch (error) {
    console.error("Chat API error:", error);
    return "Sorry, I'm having trouble connecting right now. Please try again later or reach out via email!";
  }
}

const submitChatMessage = function (message) {
  chatInput.value = message;
  chatForm.requestSubmit();
};

if (chatSuggestions) {
  const suggestions = chatSuggestions.querySelectorAll("[data-chat-suggestion]");
  for (let i = 0; i < suggestions.length; i++) {
    suggestions[i].addEventListener("click", function () {
      submitChatMessage(this.textContent.trim());
    });
  }
}

// True while a reply is pending. The input is readonly and the send button
// aria-disabled during that time, not disabled: a disabled control can't hold
// focus, so focus would fall back to <body> and a screen reader would go quiet.
// Both stay clickable/submittable, so the submit handler checks this flag.
let isChatPending = false;

const setChatPending = function (pending) {
  isChatPending = pending;
  chatInput.readOnly = pending;
  chatSendBtn.setAttribute("aria-disabled", String(pending));
};

// handle form submit
chatForm.addEventListener("submit", async function (e) {
  e.preventDefault();

  if (isChatPending) return;

  const message = chatInput.value.trim();
  if (!message) return;

  // the openers have done their job once a real question is asked
  if (chatSuggestions) {
    chatSuggestions.remove();
  }

  // block sending while processing, but keep focus inside the form. A clicked
  // suggestion was just removed, which also leaves focus on <body>.
  setChatPending(true);
  chatInput.focus();

  // add user message
  addMessage(message, true);
  chatInput.value = "";

  // show typing indicator
  addTypingIndicator();

  // send to API and get response
  const response = await sendMessage(message);

  // remove typing indicator and add bot response
  removeTypingIndicator();
  addMessage(response);

  // re-enable input
  setChatPending(false);

  // Hand focus back to the input only if it is still in the chat (or nowhere,
  // on <body>) and the panel is open. A visitor who moved on while waiting, to
  // the contact form or the nav, keeps their place and their typing; the reply
  // is announced through the live region either way.
  const active = document.activeElement;
  if (
    chatContainer.classList.contains("active") &&
    (chatContainer.contains(active) || active === document.body)
  ) {
    chatInput.focus();
  } else {
    // WebKit keeps the text caret parked beside the readonly input while focus
    // is on a button, and typing lands in the input once it turns editable
    // again. Drop that caret, but not a highlight the visitor made elsewhere.
    const selection = window.getSelection();
    if (
      selection.isCollapsed &&
      selection.anchorNode &&
      chatForm.contains(selection.anchorNode)
    ) {
      selection.removeAllRanges();
    }
  }
});
