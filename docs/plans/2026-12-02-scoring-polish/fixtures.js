// Scores and match states adapted from the November packet's concept.js.
const BOARD_FIXTURES = {
  tennis: {
    names: ['A. Sharma', 'R. Verma'],
    states: {
      mid: { phase: 'Set 2', score: ['40', '30'], games: [4, 3], sets: [1, 0], server: 'A', detail: 'Completed set 6–4.' },
      pause: { phase: 'Change ends', score: ['0', '0'], games: [4, 3], sets: [1, 0], detail: 'Seven games played in set 2. Sharma serves next.' },
      over: { phase: 'Match complete', score: ['2', '0'], winner: 'A', detail: 'Completed sets 6–4, 6–3.' },
    },
  },
  football: {
    names: ['Chennai FC', 'Mumbai FC'],
    states: {
      mid: { phase: 'Second half', clock: '12:34', score: ['2', '1'], detail: 'Two 45-minute halves.' },
      pause: { phase: 'Half time', score: ['1', '0'], detail: 'The second half has yet to start.' },
      over: { phase: 'Full time', score: ['2', '1'], winner: 'A', detail: '90 minutes played.' },
    },
  },
  basketball: {
    names: ['Chennai Hoops', 'Mumbai Hoops'],
    states: {
      mid: { phase: 'Quarter 3 of 4', clock: '04:32', score: ['54', '49'], detail: 'Four 10-minute quarters.' },
      pause: { phase: 'Quarter 3 · Paused', clock: '04:32', score: ['54', '49'], detail: 'Scoring resumes when the clock restarts.' },
      over: { phase: 'Full time', score: ['78', '74'], winner: 'A', detail: '40 minutes played.' },
    },
  },
  hockey: {
    names: ['Chennai HC', 'Mumbai HC'],
    states: {
      mid: { phase: 'Quarter 3 of 4', clock: '08:12', score: ['2', '1'], detail: 'Four 15-minute quarters.' },
      pause: { phase: 'Quarter break', score: ['2', '1'], detail: 'Quarter 4 has yet to start.' },
      over: { phase: 'Full time', score: ['3', '2'], winner: 'A', detail: '60 minutes played.' },
    },
  },
  kabaddi: {
    names: ['Chennai Raiders', 'Mumbai Warriors'],
    states: {
      mid: { phase: 'Second half', clock: '08:42', raid: '22', raider: 'A', score: ['18', '16'], onMat: [7, 7], detail: 'Both teams have seven players on the mat.' },
      pause: { phase: 'Half time', score: ['14', '12'], onMat: [7, 7], detail: 'Chennai raids first in the second half.' },
      over: { phase: 'Full time', score: ['32', '29'], winner: 'A', detail: 'No raid result is pending.' },
    },
  },
  cricket: {
    names: ['Chennai CC', 'Mumbai CC'],
    states: {
      mid: { phase: 'Second innings', score: ['145/6', '120/3'], overs: ['20.0', '16.0'], batting: 'B', detail: 'Need 26 from 24 balls · Target 146' },
      pause: { phase: 'Innings break', score: ['145/6', 'Yet to bat'], overs: ['20.0', '—'], batting: 'A', detail: 'Mumbai target 146' },
      over: { phase: 'Match complete', score: ['145/6', '146/4'], overs: ['20.0', '19.2'], batting: 'B', detail: 'Won by 6 wickets · 4 balls remaining' },
    },
  },
};
