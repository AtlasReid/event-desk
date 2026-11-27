import { initialState } from './session.js';

// Embed the bundled images so downloaded events can be opened on another computer.
async function readExampleImage(filename) {
  const response = await fetch(new URL('./example/' + filename, import.meta.url));
  if (!response.ok) throw new Error('The example images could not be loaded. Please try again.');
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('The example image could not be read.'));
    const type = filename.endsWith('.jpg') ? 'image/jpeg' : 'image/png';
    reader.readAsDataURL(blob.slice(0, blob.size, type));
  });
}

export async function createExampleEvent() {
  const [mayaPhoto, tomPhoto, ninaPhoto, eventLogo, fieldworkLogo, civicLogo] = await Promise.all([
    'maya-ellis.jpg', 'tom-avery.jpg', 'nina-patel.jpg',
    'common-ground.png', 'fieldwork-studio.png', 'civic-works.png',
  ].map(readExampleImage));
  const maya = { name: 'Maya Ellis', title: 'Community engagement lead', photo: mayaPhoto };
  const tom = { name: 'Tom Avery', title: 'Architect and design tutor', photo: tomPhoto };
  const nina = { name: 'Nina Patel', title: 'Service design director', photo: ninaPhoto };
  const event = initialState();
  event.mode = 'agenda';
  event.branding = { mode: 'name', name: 'Common Ground Forum', logo: eventLogo };
  const config = event.configs;
  config.agenda = {
    title: 'Morning agenda', page: 0,
    items: [
      { start: '08:00', end: '09:00', title: 'Welcome and registration', location: 'Lobby', speakers: [maya] },
      { start: '09:00', end: '10:00', title: 'Listening to a neighbourhood', location: 'Room A', speakers: [maya] },
      { start: '09:00', end: '10:00', title: 'Designing shared spaces', location: 'Room B', speakers: [tom] },
      { start: '09:00', end: '10:00', title: 'Making services accessible', location: 'Room C', speakers: [nina] },
      { start: '10:00', end: '10:45', title: 'Who shapes a public space?', location: 'Main theatre', speakers: [maya, tom, nina] },
    ],
  };
  config.panel = {
    title: 'Who shapes a public space?', subtitle: 'A conversation on neighbourhood design',
    speakers: [maya, tom, nina],
    sponsors: [{ name: 'Fieldwork Studio', logo: fieldworkLogo }, { name: 'Civic Works', logo: civicLogo }],
  };
  config.presentation = { index: 0, slides: [
    { title: 'Welcome to Common Ground', body: 'Take a seat for a morning of conversations about the places we share.' },
    { title: 'A question for the room', body: 'Think of a public space where you feel welcome. What makes the difference?' },
  ] };
  config.housekeeping = {
    testScheduled: true, testTime: '08:45',
    scheduledNotice: 'A fire alarm test is scheduled for {time}. Please follow the venue team’s instructions.',
    fireAlarm: 'No alarm test is planned. If the alarm sounds, follow the venue’s evacuation instructions.',
    musterPoint: 'Example venue: east courtyard, beside the assembly sign.',
    toilets: 'Example venue: beyond reception, on the left. The accessible toilet is alongside.',
  };
  config.start = { minutes: 15, message: 'Doors are open. Please take a seat in the main theatre.' };
  config.lunch = { minutes: 45, message: 'Lunch is served in the foyer. We’ll meet back in the theatre.' };
  config.back = { minutes: 10, message: 'Stretch your legs and return for the panel discussion.' };
  config.countdown = { minutes: 5, message: 'Discuss your neighbourhood idea with the person beside you.' };
  config.stopwatch = { message: 'Time each table’s closing reflection.' };
  config.fire.message = 'Follow the venue team’s evacuation instructions and go to the muster point.';
  return event;
}
