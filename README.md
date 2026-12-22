# Remix of Remix of Campus Check-In

Attendance Tracker – Jibble-style geofencing. Build just a basic version for the MVP.

The attendance system must use GPS-based location verification.

How it works
1. Student opens the attendance tracker.
2. Student enables phone location/GPS and mobile data or internet.
3. The web application obtains the student's current location.
4. The system checks whether the student is inside the authorized office's geofence radius.
5. If inside the perimeter, the Upload Image button becomes available.
6. Student uploads an attendance photo as proof.
7. System records the attendance information.

Attendance restrictions
| Condition | System behavior |
| Inside authorized radius | Upload Image enabled |
| Outside authorized radius | Upload Image disabled |
| Location disabled | Require location permission |
| Location unavailable | Display location error |
| Internet unavailable | Cannot complete online attendance submission |

Important: The system should verify the student's location on the server when submitting attendance, not rely only on hiding or showing the button in the browser.

Visual reference: the attached Jibble screenshot (map with geofence circles, clock in/out data).

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/49795f64-5e81-4341-aa02-0bc2d0b3f4a1).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
