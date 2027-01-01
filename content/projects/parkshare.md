---
title: "ParkShare"
tagline: "A marketplace for renting private parking spaces by the hour."
category: "Consumer apps"
type: "Marketplace: web & mobile apps"
order: 7
cover: /assets/images/projects/parkshare/01-parkshare-marketing.webp
coverAlt: "ParkShare marketing website in Norwegian on a laptop"
live: https://parkshareapp.no/
caseStudy: https://www.axentra.dev/case-study/parkshare
---

ParkShare connects drivers with private parking spaces that would otherwise sit empty. The platform has four parts: a marketing website, an app for drivers, a side for the people who rent out their spaces, and an admin panel. It is preparing for a planned pilot in Oslo, and booking is not open yet.

## The challenge

City drivers circle for parking while private driveways and garages stand empty. The marketplace has to work for both sides: drivers need a clear price and a way in, owners need control over their space, and the team between them needs to see every booking.

## One platform, four products

**Marketing website.** A Norwegian site that speaks to drivers and space owners separately. Owners can try prices and hours in an earnings calculator, and both sides can sign up to hear about the launch.

**Driver app.** Designed so drivers can compare location, time and price on a map, book the hours they need, then get the gate code, entrance photo and bay number.

![Two ParkShare driver app screens, one showing parked cars and one showing access instructions](/assets/images/projects/parkshare/03-parkshare-driver.webp "The driver app explains how to get in after booking")

**Provider side.** Designed so providers can list a space, set an hourly price, choose when it is available, and get an alert when a booking is confirmed or a payout is on its way.

![Phone with ParkShare booking and payout notifications, in front of a residential parking space](/assets/images/projects/parkshare/04-parkshare-provider.webp "Booking and payout alerts for providers")

**Admin panel.** One workspace for bookings, customers, providers, parking listings, payouts, reviews and support.

![ParkShare admin dashboard with booking totals, a chart and recent bookings](/assets/images/projects/parkshare/02-parkshare-admin.webp "The admin dashboard, shown with demo data")

## How it was built

The Axentra team planned how a listing becomes a booking, a payment and then a payout, and what each side should see at every step. The mobile experience is built in React Native and the admin panel in React. Stripe is being integrated for driver payments and provider payouts.

## Where it stands

The marketing website is live and collecting interest from drivers and space owners. The apps and payments are being prepared for the planned Oslo pilot, starting with Majorstuen and the city center.

## Technologies

React Native, React, Vite, Axios, Zod, Stripe.
