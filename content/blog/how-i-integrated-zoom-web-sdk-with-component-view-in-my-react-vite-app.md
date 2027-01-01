---
title: "How I integrated zoom web sdk with component view in my React+Vite App"
date: 2025-09-30
category: "Zoom SDK"
cover: /assets/images/blog/how-i-integrated-zoom-web-sdk-with-component-view-in-my-react-vite-app/1.webp
medium: https://medium.com/@khawaja.muhammad.mushood/how-i-integrated-zoom-web-sdk-with-component-view-in-my-react-vite-app-8039cae3d08e
---

So I was trying to integrate zoom web sdk into my react app but couldn’t find any source that is up to date or very reliable so here I’m writing this blog so that the issue’s that I faced don’t other have to face.

```bash
npm create vite@latest
```

First we will create a react app with vite, for this tutorial I am using to use react with typescript but you guys can go with javascript also, as this tutorial doesn’t focus on typescript learning.

```bash
npm install @zoom/meetingsdk --save
```

use this command to install meeting sdk, I am going to use component view of zoom meeting sdk as it’s more customizable.

App.tsx

```typescript
import "./App.css";
import ZoomMtgEmbedded from "@zoom/meetingsdk/embedded";

function App() {
  const client = ZoomMtgEmbedded.createClient();

  const authEndpoint = ""; // http://localhost:4000
  const meetingNumber = "";
  const passWord = "";
  const role = 0;
  const userName = "John Doe";
  const userEmail = "john.doe@example.com";
  const registrantToken = "";
  const zakToken = "";

  const getSignature = async () => {
    try {
      const req = await fetch(authEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meetingNumber: meetingNumber,
          role: role,
          videoWebRtcMode: 1,
        }),
      });
      const res = await req.json();
      const signature = res.signature as string;
      startMeeting(signature);
    } catch (e) {
      console.log(e);
    }
  };

  async function startMeeting(signature: string) {
    const meetingSDKElement = document.getElementById("meetingSDKElement")!;
    try {
      await client.init({
        zoomAppRoot: meetingSDKElement,
        language: "en-US",
        patchJsMedia: true,
        leaveOnPageUnload: true,
      });
      await client.join({
        signature: signature,
        meetingNumber: meetingNumber,
        password: passWord,
        userName: userName,
        userEmail: userEmail,
        tk: registrantToken,
        zak: zakToken,
      });
      console.log("joined successfully");
    } catch (error) {
      console.log(error);
    }
  }

  return (
    <div className="App">
      <main>
        <h1>Zoom Meeting SDK Sample React</h1>
        {/* For Component View */}
        <div id="meetingSDKElement">
          {/* Zoom Meeting SDK Component View Rendered Here */}
        </div>
        <button onClick={getSignature}>Join Meeting</button>
      </main>
    </div>
  );
}

export default App;
```

Let’s start with _getSignature_ function now it need two values first is _meetingNumber_ this now can be get through zoom app just create a meeting and add it’s _meetingNumber_ here, for this I am going to use _role 0_ which mean’s that user will entered the meeting as a participant not host, now you can password also if the meeting that want to join is password protected if it’s then you can keep that field empty as well.

app.css

```css
main {
  width: 70%;
  margin: auto;
  text-align: center;
}

main button {
  margin-top: 20px;
  background-color: #2D8CFF;
  color: #ffffff;
  text-decoration: none;
  padding-top: 10px;
  padding-bottom: 10px;
  padding-left: 40px;
  padding-right: 40px;
  display: inline-block;
  border-radius: 10px;
  cursor: pointer;
  border: none;
  outline: none;
}

main button:hover {
  background-color: #2681F2;
}
```

index.css

```css
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen',
    'Ubuntu', 'Cantarell', 'Fira Sans', 'Droid Sans', 'Helvetica Neue',
    sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

html, body {
  min-width: 0 !important;
}

#zmmtg-root {
  display: none;
  min-width: 0 !important;
}

iframe#webpack-dev-server-client-overlay{display:none!important}
```

I have added my app.css and index.css so you guys just the jist of how you can style your component view.   
Now we need a backend which give me signature because we can’t generate signature on frontend, so here we go , for this I am going to use express.js backend

index.js

```javascript
import cors from 'cors'
import dotenv from 'dotenv'
import express from 'express'
import { KJUR } from 'jsrsasign'
import { inNumberArray, isBetween, isRequiredAllOrNone, validateRequest } from './validations.js'

dotenv.config()
const app = express()
const port = process.env.PORT || 4000

app.use(express.json(), cors())
app.options('*', cors())

const propValidations = {
  role: inNumberArray([0, 1]),
  expirationSeconds: isBetween(1800, 172800),
  videoWebRtcMode: inNumberArray([0, 1])
}

const schemaValidations = [isRequiredAllOrNone(['meetingNumber', 'role'])]

const coerceRequestBody = (body) => ({
  ...body,
  ...['role', 'expirationSeconds', 'videoWebRtcMode'].reduce(
    (acc, cur) => ({ ...acc, [cur]: typeof body[cur] === 'string' ? parseInt(body[cur]) : body[cur] }),
    {}
  )
})

app.post('/', (req, res) => {
  const requestBody = coerceRequestBody(req.body)
  const validationErrors = validateRequest(requestBody, propValidations, schemaValidations)

  if (validationErrors.length > 0) {
    return res.status(400).json({ errors: validationErrors })
  }

  const { meetingNumber, role, expirationSeconds, videoWebRtcMode } = requestBody
  const iat = Math.floor(Date.now() / 1000)
  const exp = expirationSeconds ? iat + expirationSeconds : iat + 60 * 60 * 2
  const oHeader = { alg: 'HS256', typ: 'JWT' }

  const oPayload = {
    appKey: process.env.ZOOM_MEETING_SDK_KEY,
    sdkKey: process.env.ZOOM_MEETING_SDK_KEY,
    mn: meetingNumber,
    role,
    iat,
    exp,
    tokenExp: exp,
    video_webrtc_mode: videoWebRtcMode
  }

  const sHeader = JSON.stringify(oHeader)
  const sPayload = JSON.stringify(oPayload)
  const sdkJWT = KJUR.jws.JWS.sign('HS256', sHeader, sPayload, process.env.ZOOM_MEETING_SDK_SECRET)
  return res.json({ signature: sdkJWT, sdkKey: process.env.ZOOM_MEETING_SDK_KEY })
})

app.listen(port, () => console.log(`Zoom Meeting SDK Auth Endpoint Sample Node.js, listening on port ${port}!`))
```

validations.js

```javascript
const isValidationError = (value) => typeof value?.property !== 'undefined' && typeof value?.reason !== 'undefined'

/* CURRIED VALIDATORS */
export const inNumberArray = (allowedNumbers) => (property, value) => {
  if (typeof value === 'undefined') return

  if (typeof value !== 'number' || isNaN(value)) {
    return {
      property,
      reason: `Value ${value} not allowed, must be of type number`
    }
  }

  if (!allowedNumbers.includes(value)) {
    return {
      property,
      reason: `Value is not valid. Got ${value}, expected ${allowedNumbers}`
    }
  }
}

export const isBetween = (min, max) => (property, value) => {
  if (typeof value === 'undefined') return

  if (typeof value !== 'number' || isNaN(value)) {
    return {
      property,
      reason: `Value ${value} not allowed, must be of type number`
    }
  }

  if (value < min || value > max) {
    return {
      property,
      reason: `Value must in between ${min} and ${max}`
    }
  }
}

export const isRequiredAllOrNone = (requiredKeys) => (body) => {
  const presentKeys = Object.keys(body).filter((x) => typeof body[x] !== 'undefined')
  const isValid =
    requiredKeys.every((x) => presentKeys.includes(x)) || requiredKeys.every((x) => !presentKeys.includes(x))

  if (!isValid) {
    return {
      property: '$schema',
      reason: `If one of the following properties is present, all or none must be present: ${requiredKeys.join(', ')}`
    }
  }
}

/* VALIDATION RUNNER */
export const validateRequest = (body, propertyValidator, schemaValidator) => {
  const schemaValidations = schemaValidator.map((validator) => validator?.(body))
  const propValidations = Object.keys(propertyValidator).flatMap((property) => {
    const value = body?.[property]
    const func = propertyValidator[property]
    const validations = Array.isArray(func) ? func.map((f) => f(property, value)) : func?.(property, value)
    return Array.isArray(validations) ? validations : [validations]
  })
  return schemaValidations.concat(propValidations).filter(isValidationError)
}
```

so you guys don’t spend much on debugging why you are not getting signature from your backend.

```ini
ZOOM_MEETING_SDK_KEY=YOUR_MEETING_SDK_KEY
ZOOM_MEETING_SDK_SECRET=YOUR_MEETING_SDK_SECRET
```

This is example of what your env should have to connect with zoom to give you guys valid signature, don’t worry guys I will also walk you through how to get these keys, I think zoom documentation for getting these keys is not much updated but that’s just me.

To get these keys you guys must have a zoom account, If you guys don’t have it don’t worry it’s free to create.

Just go zoom website and create one, after creating zoom account now we have to go to zoom marketplace.

And login with your zoom account, from here we will get zoom keys,

![How I integrated zoom web sdk with component view in my React+Vite App](/assets/images/blog/how-i-integrated-zoom-web-sdk-with-component-view-in-my-react-vite-app/1.webp)

Go to develop option which I have highlighted in image with arrow marker after clicking on the develop you with get options like this

![How I integrated zoom web sdk with component view in my React+Vite App](/assets/images/blog/how-i-integrated-zoom-web-sdk-with-component-view-in-my-react-vite-app/2.webp)

Select Build app option and this dialog will appear

![How I integrated zoom web sdk with component view in my React+Vite App](/assets/images/blog/how-i-integrated-zoom-web-sdk-with-component-view-in-my-react-vite-app/3.webp)

Select General App and after selecting that you will be moved to this page,

![How I integrated zoom web sdk with component view in my React+Vite App](/assets/images/blog/how-i-integrated-zoom-web-sdk-with-component-view-in-my-react-vite-app/4.webp)

now Client ID is for ZOOM\_MEETING\_SDK\_KEY and Client Secret is for ZOOM\_MEETING\_SDK\_SECRET. The docs that helped me was zoom developer forum and and zoom documentation for component view

Happy coding.
