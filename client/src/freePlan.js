// Free plan: what a signed-in learner without a subscription can open when FREE_TIER=on on the server.
// Plain module (no JSX): the server imports it too, so the client lock and the server check read one list.
// Everything else is shown with a lock and an "unlock the full course" button.
export const FREE_PLAN = {
  // the first lessons of the first unit of the course (client/src/course/courseData.js)
  lessons: ['f1', 'f2', 'f3'],
  // Situations engine (server/stage3/situations.js)
  situations: ['cafe-order', 'directions', 'airport-checkin', 'meet-neighbour'],
  // graded reader (client/src/readerTexts.js)
  reader: ['a1-morning', 'a1-market'],
  // guided immersion scenes (client/src/data.js scenarios)
  scenarios: ['airport'],
};

export const isFree = (kind, id) => (FREE_PLAN[kind] || []).includes(id);
