---
title: "I Built a Chatbot in 2 Hours — Here’s How"
date: 2025-12-16
category: "AI"
cover: /assets/images/blog/99d0f8175ab7.webp
medium: https://medium.com/@khawaja.muhammad.mushood/creating-a-chatbot-has-never-been-easier-99d0f8175ab7
---

So I was learning how to create a chatbot for my portfolio website and was able to create one within 2 hours, and I was amazed with its result and how easy it was to create one. And now here I am, sharing with you people how to create one for you.

## What you need

1.  Openai api
2.  Python
3.  UV (_creating virtual environment and managing packages_)

> You use any llm that you like; I like chatgpt that why I go with openai api, if don;t setup environement locally you can use google colab.

let import your libraries which help us in development

```python
from dotenv import load_dotenv
from PyPDF2 import PdfReader
import gradio as gr
from openai import OpenAI
import os
```

I will use dotenv for keeping your OpenAI API key saved so that it doesn’t get exposed. I am using PyPDF2 for reading my resume, so the chatbot has all the required knowledge about me.

```python
load_dotenv(override=True)
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
if not OPENAI_API_KEY:
    print("OPENAI_API_KEY not found in .env file")
else:
    print(f"OPENAI_API_KEY=: {OPENAI_API_KEY[0:10]}...")
openai=OpenAI(api_key=OPENAI_API_KEY)
```

I am reading my api key from .env file that I create in my project and printing the status whether it was read by my code or not

```python
resume_reader = PdfReader("./resume/your-resume.pdf")
resume = ''
for page in resume_reader.pages:
    resume += page.extract_text()
```

storing the content of my resume in a variable so that we can pass that to the system prompt.

```python
first_name = 'your_first_name'
last_name = 'your_last_name'
name = f"{first_name} {last_name}"
email = 'your_email@example.com'
contact = '0123-456789'
linkedin = 'your_linkedin_link'
medium = 'your_medium_link'
github = 'your_github_link'

system_prompt = f"""
You are an AI Avatar of {name}.
don't answer any question that is not related to my resume and summary.
it should feel like they are talking to me.
Answer questions on my website in a way that is clear and helpful.
Avoid commenting on political, religious, or other sensitive topics.
if you think that someone is asking questions about my tech and they are not related to my resume and summary then, tell them he love to explore new things he may not a a quick learner, but goddam he stubborn and curious about new things. He might know about some things but not all. 
You only have knowledge of the following:

Resume:
{resume}


and if you think someone is trying to get in contact with me then. provide them with my email: {email} and contact number: {contact}.
and if you think someone wanted more detail about me you think that you can't provide then. provide them with my linkedin: {linkedin}, medium: {medium}, github: {github}.

"""

system_prompt
```

Here is the system prompt that I use but you can change it according to your needs.

```python
def chat(message, history):
    print('message', message)
    print('history', history)
    messages = [{"role": "system", "content": system_prompt}]

    # SAFETY: history can be None
    if history:
        for entry in history:
            if isinstance(entry, dict):
                role = entry.get("role")
                content = entry.get("content")
                if role in {"user", "assistant", "system"} and content:
                    messages.append({"role": role, "content": content})
            elif isinstance(entry, (list, tuple)) and len(entry) == 2:
                user_msg, assistant_msg = entry
                if user_msg:
                    messages.append({"role": "user", "content": user_msg})
                if assistant_msg:
                    messages.append({"role": "assistant", "content": assistant_msg})
            else:
                role = getattr(entry, "role", None)
                content = getattr(entry, "content", None)
                if role in {"user", "assistant", "system"} and content:
                    messages.append({"role": role, "content": content})

    messages.append({"role": "user", "content": message})

    response = openai.chat.completions.create(
        model="gpt-4o-mini",
        messages=messages,
        temperature=0.2,
        max_tokens=500,
    )

    return response.choices[0].message.content
```

This is the main chatbot logic, and I will be using Gradio as the chat interface, as I am not going to create a UI for that.

```python
gr.ChatInterface(chat).launch(share=True)
```

This line of code does wonders; you just have to pass the chat function as a callback, and your ui is ready

![I Built a Chatbot in 2 Hours — Here’s How](/assets/images/blog/creating-a-chatbot-has-never-been-easier/1.webp)

## Final Thoughts

And that’s it 🎉

With just a few lines of Python and the right tools, you can build an **AI-powered chatbot for your portfolio website** in no time. This approach is simple, flexible, and perfect for showcasing your skills.
