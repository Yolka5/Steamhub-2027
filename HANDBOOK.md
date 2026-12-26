# The new Handbook

Status (26 Dec 2026): being tried out, only on localhost. The live Handbook is unchanged.

`npm run dev`, then `/handbook/new`: one drawing, the elevator, for Yoni to judge before any other drawing or page is made in this style.

## Decisions

- Articles a person would read, in English and Hebrew, with their own language switch apart from Steamhub's.
- Article texts live in the database behind sign-in, never in this repo.
- Our own failures stay in, people's names stay out.
- First three articles, then feedback, then the other ten.
- Only loaded when `import.meta.env.DEV`, so nothing of it is in the built site.

## The drawing (`src/handbook`)

- `scene.ts`: draws moving pieces. Ink lines first, then metal from the floor up, real shadows.
- `elevator.ts`: the model in mm. Everything that moves follows from the carriage's lift and the rigging.
- `ElevatorDrawing.tsx`: dragging, springs, and the numbers on the drawing.
- The pull shown is only holding the weight: cascade 2 x carriage + stage, continuous the carriage, then carriage + stage.
- Its few words aren't translated yet: they come with the Handbook's own languages.
