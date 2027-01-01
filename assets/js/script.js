"use strict";

// The header sits on the cobalt hero until the hero has scrolled past it.
const header = document.querySelector("[data-header]");
const hero = document.querySelector("[data-hero]");

if (hero && window.IntersectionObserver) {
  new IntersectionObserver(
    function (entries) {
      header.toggleAttribute("data-over", entries[0].isIntersecting);
    },
    { rootMargin: "-" + header.offsetHeight + "px 0px 0px 0px" },
  ).observe(hero);
}

// Below 1024px the navigation is a full-screen panel. Everything behind it is
// inert while it is open, so focus stays in the header.
const menuToggle = document.querySelector("[data-menu-toggle]");
const behindMenu = document.querySelectorAll("main, footer");

const setMenuOpen = function (isOpen) {
  menuToggle.setAttribute("aria-expanded", String(isOpen));
  document.documentElement.classList.toggle("menu-open", isOpen);
  behindMenu.forEach(function (element) {
    element.inert = isOpen;
  });
};

const isMenuOpen = function () {
  return menuToggle.getAttribute("aria-expanded") === "true";
};

menuToggle.addEventListener("click", function () {
  setMenuOpen(!isMenuOpen());
});

// links to a section of this same page don't load a new one, so close by hand
document.getElementById("siteNav").addEventListener("click", function (event) {
  if (event.target.closest("a")) setMenuOpen(false);
});

document.addEventListener("keydown", function (event) {
  if (event.key === "Escape" && isMenuOpen()) {
    setMenuOpen(false);
    menuToggle.focus();
  }
});

window.matchMedia("(min-width: 1024px)").addEventListener("change", function () {
  setMenuOpen(false);
});

// project filters
const filterButtons = document.querySelectorAll("[data-filter-btn]");
const filterItems = document.querySelectorAll("[data-filter-item]");
const filterStatus = document.querySelector("[data-filter-status]");

filterButtons.forEach(function (button) {
  button.addEventListener("click", function () {
    const category = button.dataset.filterBtn;
    let shown = 0;

    filterItems.forEach(function (item) {
      item.hidden = category !== "" && item.dataset.filterItem !== category;
      if (!item.hidden) shown += 1;
    });

    filterButtons.forEach(function (other) {
      other.setAttribute("aria-pressed", String(other === button));
    });

    filterStatus.textContent = shown + (shown === 1 ? " project" : " projects");
  });
});

if (document.querySelector("[data-form]")) {
  // contact form variables
  const form = document.querySelector("[data-form]");
  const formInputs = document.querySelectorAll("[data-form-input]");
  const formBtn = document.querySelector("[data-form-btn]");
  const formBtnLabel = document.querySelector("[data-form-btn-label]");
  const formStatus = document.querySelector("[data-form-status]");

  const CONTACT_EMAIL = "khawaja.muhammad.mushood@gmail.com";

  // `required` accepts "   ", so flag whitespace-only text as invalid ourselves.
  // A custom validity error counts for checkValidity()
  // and for :user-invalid (the field shows the error style after interaction).
  // Empty values are left to `required`; email fields are already stripped.
  const checkBlankInput = function (input) {
    const isBlank = input.value !== "" && input.value.trim() === "";
    input.setCustomValidity(isBlank ? "This field can't be blank." : "");
  };

  // True while a submission is in flight. The button is disabled only then: for an
  // incomplete form it stays live, and pressing it points at the field to fix.
  let isFormSending = false;

  const setFormSending = function (sending) {
    isFormSending = sending;
    formBtn.disabled = sending;
  };

  // add event to all form input field
  for (let i = 0; i < formInputs.length; i++) {
    formInputs[i].addEventListener("input", function () {
      checkBlankInput(this);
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

    setFormSending(true);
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
      setFormSending(false);
      setFormStatus(
        "Message sent. I'll reply within a couple of days.",
        "is-success",
      );
      restoreFocus(formStatus);
    } catch (error) {
      console.error("Contact form error:", error);
      setFormSending(false);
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
  setMenuOpen(false);
  chatContainer.classList.toggle("active");

  const isOpen = chatContainer.classList.contains("active");
  chatFab.setAttribute("aria-expanded", String(isOpen));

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

// Escape closes the panel, the way every other dialog on the web does. The panel is
// not modal, so it only answers to Esc while focus is in it, on its button, or
// nowhere (<body>); in the contact form or the nav, Esc is not meant for it and
// closing would also yank focus out of the field the visitor is typing in.
document.addEventListener("keydown", function (event) {
  if (
    event.key !== "Escape" ||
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
