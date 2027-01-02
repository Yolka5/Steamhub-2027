/* Students work without auto wiring and hints in the lessons, never on the real robot. The page around this frame decides */
const Role = {get student() { return Host.student; }, get name() { return Host.student ? 'student' : 'mentor'; }, on() {}};
if (Host.student) document.documentElement.classList.add('student');
