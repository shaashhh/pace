// The line under the greeting. Real people, and only lines whose source could be found;
// those with no name are Pace's own. h: lock in. c: hopeful. n: for late at night.
export const QUOTES = [
  ['h', 'Would you fear someone putting in the same effort as you?'],
  ['h', "The magic you are looking for is in the work you're avoiding.", 'Chris Williamson'],
  ['h', "What's there to be happy about? The job's not finished.", 'Kobe Bryant, two wins from a title'],
  ['h', 'How do we consume as much of your time and conscious attention as possible?', 'Sean Parker, on building Facebook'],
  ['n', 'We are really competing with sleep on the margin.', 'Reed Hastings, running Netflix'],
  ['h', 'While we are postponing, life speeds by.', 'Seneca'],
  ['h', 'It is not that we have a short time to live, but that we waste a lot of it.', 'Seneca'],
  ['h', 'You are in danger of living a life so comfortable and soft that you will die without ever realizing your true potential.', 'David Goggins'],
  ['h', 'Inspiration is for amateurs. The rest of us just show up and get to work.', 'Chuck Close, painter'],
  ['h', 'How we spend our days is, of course, how we spend our lives.', 'Annie Dillard'],
  ['h', 'Enthusiasm is common. Endurance is rare.', 'Angela Duckworth'],
  ['h', 'You do not rise to the level of your goals. You fall to the level of your systems.', 'James Clear'],
  ['h', 'Every action you take is a vote for the type of person you wish to become.', 'James Clear'],
  ['h', 'The first principle is that you must not fool yourself, and you are the easiest person to fool.', 'Richard Feynman'],
  ['h', 'What I cannot create, I do not understand.', 'Richard Feynman, on his blackboard'],
  ['h', 'A wealth of information creates a poverty of attention.', 'Herbert Simon, 1971'],
  ['h', 'Nothing is so fatiguing as the eternal hanging on of an uncompleted task.', 'William James'],
  ['h', 'Most of us have two lives. The life we live, and the unlived life within us. Between the two stands Resistance.', 'Steven Pressfield'],
  ['h', 'Arise, awake, and stop not till the goal is reached.', 'Swami Vivekananda'],
  ['h', 'The impediment to action advances action. What stands in the way becomes the way.', 'Marcus Aurelius'],
  ['h', "I've failed over and over and over again in my life. And that is why I succeed.", 'Michael Jordan'],
  ['h', 'Tell me, what is it you plan to do with your one wild and precious life?', 'Mary Oliver'],
  ['h', 'You picked up the phone. What were you avoiding?'],
  ['h', 'An hour of scrolling. Name one thing you remember.'],
  ['h', 'You said tomorrow yesterday.'],
  ['h', 'Someone with your exact excuses is studying right now.'],
  ['h', 'Nobody is coming to do this for you.'],
  ['c', 'Ever tried. Ever failed. No matter. Try again. Fail again. Fail better.', 'Samuel Beckett'],
  ['c', 'Just keep going. No feeling is final.', 'Rainer Maria Rilke'],
  ['c', 'In the depths of winter, I finally learned that within me there lay an invincible summer.', 'Albert Camus'],
  ['c', 'You may encounter many defeats, but you must not be defeated.', 'Maya Angelou'],
  ['c', 'Life is not easy for any of us. But what of that? We must have perseverance and above all confidence in ourselves.', 'Marie Curie'],
  ['c', 'The chief beauty about the constant supply of time is that you cannot waste it in advance.', 'Arnold Bennett'],
  ['c', 'Slow days still count. Come back tomorrow anyway.'],
  ['c', "You don't have to feel ready. You just have to sit down."],
  ['c', "You've had bad weeks before. You're still here."],
  ['c', 'Future you is already grateful for the next ten minutes.'],
  ['n', 'Tomorrow is decided in the next ten minutes. Put it across the room.'],
  ['n', 'Nothing you find tonight will be worth the morning.'],
].map(([mood, text, by = '']) => ({ mood, text, by }));

/** Two hard ones, then a hopeful one. After ten at night only the gentle and the sleepy. Nothing comes back until ten others have been. */
export function nextQuote({ own = [], off = [], past = [], min = 720, turn = 0, roll = Math.random }) {
  const night = min >= 1320 || min < 240, hidden = new Set(off), all = [...own.map((q) => ({ mood: 'h', by: '', ...q, own: true })), ...QUOTES].filter((q) => !hidden.has(q.text));
  const want = night ? ['c', 'n'] : turn % 3 === 2 ? ['c'] : ['h'], pool = all.filter((q) => want.includes(q.mood)), rested = pool.filter((q) => !past.slice(-10).includes(q.text));
  const from = rested.length ? rested : pool.length ? pool.filter((q) => q.text !== past.at(-1) || pool.length === 1) : all;
  return from[Math.floor(roll() * from.length)] ?? null;
}
