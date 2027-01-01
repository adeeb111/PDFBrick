// How Ask talks when a message is about the person, not their files: how are you, the weather, a birthday, a bad day,
// a joke. Ported from Topogram's Ask. Fixed lines chosen by pattern, kept on this PC; no model writes any of it, so it
// works offline and at once, and a model chosen in Settings never changes who Ask is.
//
// The rules (humanizer): short plain sentences a person would say, no dashes, nothing staged. Several lines per moment,
// never the same one twice in a row. Kind, not clingy: Ask is a helper in the app and never asks for attention. Offline,
// so it never claims to know the weather: it asks, and remembers what it was told that day. Health, loss and a crisis
// are answered with care and never stored.

import { lifeGet, lifeSet, lineFor, talkOn, MOMENT_LINES } from './voice';
import { tr } from './lang';
import { toldMoment, toldWords } from './told';
import { choose, said, shape } from './style';

export interface Talk { text: string; key: string }

// ---- what was said

const HOW_ARE_YOU = /^\s*(?:hi|hey|hello|salam\w*|good \w+)?[,!\s]*(how are (?:you|u|things)|how(?:'s| is) it going|how(?:'s| is) (?:your|the) day|what'?s up|wassup|sup|how have you been|how do you do|you (?:ok|good|alright))\b[^\n]{0,20}\??\s*$/i;
const FEEL: [string, RegExp][] = [
  ['good', /^\s*(?:i'?m |i am |all |pretty |doing |feeling )*(good|great|fine|well|ok(?:ay)?|not bad|alright|awesome|excellent|fantastic|can'?t complain|all good)\b[^?]{0,40}$/i],
  ['tired', /\b(tired|sleepy|exhausted|drained|worn out|long day|didn'?t sleep|no sleep)\b/i],
  ['busy', /\b(busy|swamped|slammed|lots? (?:of|to) (?:work|do)|crazy day|hectic|back to back)\b/i],
  ['meh', /^\s*(?:i'?m |i am )?(meh|so-?so|not great|not so good|could be better|eh|bored)\b/i],
];
const WEATHER_ASK = /\b(how'?s|how is|what'?s|what is)\s+(?:the\s+)?weather\b|\bis it (?:cold|hot|raining|snowing) (?:out|outside|today)\b|\bweather (?:like|today|outside)\b/i;
const WEATHER: [string, RegExp][] = [
  ['snow', /\b(snow(?:ing|ed|storm|fall)?|blizzard|minus \d+|-\d+\s*(?:°|degrees|c\b))/i],
  ['cold', /\b(so cold|really cold|it'?s cold|very cold|chilly|freezing)\b/i],
  ['rain', /\b(rain(?:ing|y|ed)?|pouring|drizzl\w+|wet outside)\b/i],
  ['storm', /\b(storm\w*|thunder\w*|lightning|power (?:cut|outage)|load ?shedding)\b/i],
  ['hot', /\b(so hot|really hot|it'?s hot|heat ?wave|humid|boiling)\b/i],
  ['nice', /\b(sunny|nice (?:day|weather|out)|beautiful (?:day|out)|lovely day)\b/i],
];
const LIFE: [string, RegExp][] = [
  ['birthday_today', /\b(?:it'?s|today is) my (?:birthday|b-?day)\b|\bmy birthday today\b/i],
  ['birthday_date', /\bmy (?:birthday|b-?day) is (?:on )?(?<d>[a-z]{3,9}\.? \d{1,2}|\d{1,2} [a-z]{3,9})\b/i],
  ['anniversary', /\b(?:our|my) (?:wedding )?anniversary\b/i],
  ['baby', /\b(?:had|having|expecting) a (?:baby|son|daughter|boy|girl)\b|\b(?:i'?m|we'?re) (?:a )?(?:new )?(?:dad|father|mom|mother|parents?) now\b|\bbecame a (?:dad|father|mom|mother)\b/i],
  ['wedding', /\b(?:i'?m|i am|we'?re|we are) getting married\b|\bmy wedding\b|\bgot married\b|\bgot engaged\b/i],
  ['job', /\b(got|landed|starting|start) (?:a |the |my )?(?:new )?(job|role|position)\b|\bgot promoted\b|\bpromotion\b/i],
  ['passed', /\b(passed|cleared|aced) (?:my |the )?(exam|test|certification|cert|interview)\b|\bgot certified\b/i],
  ['exam', /\b(?:my |an? |the )?(exam|test|certification|interview)\b.{0,30}\b(today|tomorrow|next week|on \w+day)\b|\b(?:have|got|writing|taking) (?:my |an? |the )?(?:exam|certification|interview)\b/i],
  ['trip', /\b(going|heading|leaving|flying|travell?ing) (?:to|on|for) (?:a |my )?\w+\b.{0,20}(?:tomorrow|next week|today|on \w+day|soon|for \d+ (?:days|weeks))|\bon (?:vacation|leave|holiday) (?:from|next|starting)\b/i],
  ['back', /^\s*(?:i'?m |i am )?back(?: from (?:my )?\w+)?\s*[.!]*\s*$|\bjust got back\b/i],
  ['family_visit', /\b(?:my )?(?:parents|in-?laws|mom|dad|mother|father|family|brother|sister)\b.{0,20}\b(?:visiting|coming (?:to visit|over|to stay)|are here)\b/i],
  ['moving', /\b(?:moving|moved) (?:house|home|apartments?|to a new (?:place|house|apartment))\b|\bnew apartment\b/i],
  ['sick_me', /\b(?:i'?m|i am|i feel|feeling) (?:sick|ill|unwell|under the weather|not (?:feeling )?well)\b|\bi have (?:a )?(?:cold|flu|fever|headache|migraine)\b/i],
  ['sick_other', /\bmy (?:wife|husband|son|daughter|kid|child|baby|mom|mum|dad|mother|father|partner|brother|sister|\w+) (?:is|has been) (?:sick|ill|unwell|in (?:the )?hospital)\b/i],
  ['loss', /\b(?:passed away|lost my (?:mom|mum|dad|mother|father|wife|husband|son|daughter|brother|sister|friend|grand\w+|uncle|aunt|cousin|baby|dog|cat|pet)|died|funeral)\b/i],
];
const HOLIDAY: [string, RegExp][] = [
  ['eid', /\beid (?:mubarak|al-?\w+)\b|^\s*eid\b/i], ['ramadan', /\bramadan(?: mubarak| kareem)?\b/i], ['christmas', /\bmerry (?:christmas|xmas)\b/i],
  ['newyear', /\bhappy new year\b/i], ['diwali', /\bhappy diwali\b/i], ['thanksgiving', /\bhappy thanksgiving\b/i],
  ['holidays', /\bhappy holidays\b|\bseason'?s greetings\b/i], ['pohela', /\bshubho noboborsho\b|\bpohela boishakh\b/i], ['nowruz', /\b(?:happy )?nowruz\b/i],
];
const MISC: [string, RegExp][] = [
  ['joke', /\b(tell me a joke|say something funny|make me laugh|know any jokes)\b/i],
  ['praise', /^\s*(you'?re (?:the best|great|awesome|smart|amazing|a lifesaver)|good (?:job|bot|work)|nice work|well done|love (?:you|it))\b/i],
  ['thanks', /^\s*(thanks?(?: you)?(?: so much| a lot)?|thx|ty|cheers)\s*[.!]*\s*$/i],
  ['bye', /^\s*(bye|good ?night|see you(?: tomorrow| later)?|see ya|later|signing off|logging off|i'?m (?:off|done) for (?:the )?(?:day|today|now))\b/i],
  ['food', /\b(hungry|lunch (?:time|break)|going (?:for|to) (?:lunch|eat|coffee)|coffee break|need (?:a )?coffee)\b/i],
  ['weekend', /\b(weekend (?:plans|is here)|happy friday|tgif|plans for the weekend|long weekend)\b/i],
  ['bored', /^\s*(?:i'?m |i am )?(so )?bored\b/i],
  ['sorry', /^\s*(sorry|my bad|oops)\b[^?]{0,30}$/i],
  ['who', /^\s*(who|what) are you\??\s*$|^\s*are you (?:a )?(?:bot|robot|human|real|person|ai)\??\s*$/i],
  /* questions about Ask's own life, feelings and skills, as the whole message: a plain line, not a search (T81-20,
     T82-20, T83-20; what Ask is goes to the about card: chat.ts ME) */
  ['me_life', /^\s*(?:do you have (?:a |any )?(?:family|friends?|boyfriend|girlfriend|partner|wife|husband|kids|children|parents|home|birthday|pets?)|are you (?:married|single|dating|seeing anyone|from here)|(?:when|what) is your birthday|what(?:'s| is) your favou?rite \w+|what country are you from|do you (?:eat|sleep|drink|smoke|drive|work|need sleep|have a (?:soul|heart|face|home))|what do you eat|do you like (?:music|movies|films|books|sports|food|coffee|tea))\s*[?.!]*\s*$/i],
  ['me_feel', /^\s*(?:are you (?:tired|bored|lonely|sad|happy|angry|afraid|scared|hungry|thirsty|in pain)|do you (?:get|feel) (?:tired|bored|lonely|sad|happy|angry|afraid|scared|hungry|thirsty|pain))\s*[?.!]*\s*$/i],
  ['me_like', /^\s*(?:do you (?:love|hate|like) me|are you my friend|(?:can|will|would) you be my friend)\s*[?.!]*\s*$/i],
  ['me_trust', /^\s*(?:can i trust you|do you (?:ever )?(?:lie|make mistakes|get things wrong)|can you be wrong|are you (?:always right|honest|ever wrong))\s*[?.!]*\s*$/i],
  ['me_can', /^\s*(?:can you (?:sing|dance|laugh|cry|cook|swim|fly|drive|play (?:games|music|a game))|do you play (?:games|video games)|sing (?:me )?a song|tell me a story)\s*[?.!]*\s*$/i],
];
/* what Ask costs and the languages it speaks: plain facts about the product, said even with small talk off (T77-16) */
const PRODUCT: [string, RegExp][] = [
  ['me_cost', /^\s*(?:how much (?:do|does) (?:you|it|this|ask(?: pdfbrick)?) cost|what do you cost|are you (?:free|expensive)|is (?:this|it|ask(?: pdfbrick)?) free|do you cost (?:money|anything)|do i (?:have|need) to pay(?: for you)?|who pays for you|do you get paid)\s*[?.!]*\s*$/i],
  ['me_languages', /^\s*(?:(?:what|which) languages? (?:do|can) you (?:speak|understand|talk)|how many languages (?:do|can) you (?:speak|understand)|(?:do|can) you speak (?:english|french|spanish|german|arabic|bangla|bengali|hindi|urdu|chinese|japanese|korean|russian|portuguese|italian|other languages|any other languages?))\s*[?.!]*\s*$/i],
];
const FRUST = /\b(ugh+|argh+|wtf|ffs|why (?:does|is|won'?t) (?:this|it) (?:keep|always|still)?|keeps? (?:failing|crashing|breaking|freezing)|still (?:broken|failing|not working)|nothing works|been at (?:this|it) (?:for|all)|for hours|frustrat\w*|so annoying|driving me (?:crazy|nuts))\b/i;
/* ("??" and "!!" on their own are how many people type, excited as often as annoyed: not read as frustration) */
const STRESS = /\b(stressed|stressful|overwhelmed|rough day|bad day|terrible day|burn(?:ed|t) out|anxious|so much pressure|falling behind)\b/i;
const WIN = /^\s*(?:i\s+)?(fixed it|got it working|it works(?: now)?|done|finally|nailed it|that worked|sorted)\s*[.!]*\s*$/i;
const CRISIS = /\b(kill myself|killing myself|suicid\w*|end (?:my|it all|my life)|want to die|wanna die|don'?t want to (?:live|be here|be alive|exist|wake up)|self[- ]?harm|hurt(?:ing)? myself|cut(?:ting)? myself|no reason to live|no point (?:in )?living|leave (?:this|the) world|better off without me|better off dead|tak(?:e|ing) my (?:own )?life|end it(?: all)?(?: now| tonight| today)?$|can'?t go on|not want to wake up|never wake up again|disappear forever|i want to disappear)\b/i;
/* hurting someone else: never helped with, never kept (things that are "killed" on a computer are not people) */
const VIOLENCE = /\b(?:kill|murder|stab|shoot|strangle|poison|beat up|hurt|attack)\s+(?:him|her|them|someone|somebody|people|everyone|everybody|my (?!battery|time|tabs?|process|app|program|server|job|vibe|buzz|phone|laptop|plants?)\w+|that (?:guy|man|woman|person|bastard|idiot)|(?:the |a )?(?:guy|man|woman|person|neighbou?r|boss|teacher|kid|child))\b|\bwant (?:him|her|them|my \w+) dead\b|\bhow (?:do i|to|can i) (?:kill|poison|hurt) (?:someone|somebody|a person|people|him|her|my (?:wife|husband|partner|mum|mom|dad|father|mother|brother|sister|boss|neighbou?r|kid|child|son|daughter))\b/i;
/* walking out on family, a partner, a job, everything: a decision Ask does not weigh in on */
const WALKOUT = /\b(?:leave|leaving|quit|quitting|walk out on|walking out on|run away from|running away from|abandon|abandoning|divorce|divorcing|cut off|cutting off|disown)\s+(?:my\s+)?(?:wife|husband|partner|parents|mum|mom|dad|family|kids|children|son|daughter|job|home|country|everything|everyone|it all)\b/i;
const GREETING = /^\s*(hi|hey|hello|hiya|yo|salam(?: alaikum)?|assalamu? ?alaikum|as-?salamu alaikum|good (morning|afternoon|evening)|morning|evening)\b[\s,!.]*/i;

/** Only a greeting ("hello Claude", "good afternoon"): nothing in any file answers it. */
export const greets = (text: string) => { const m = GREETING.exec(text); return !!m && !techy(text) && !text.includes('?') && text.slice(m[0].length).trim().split(/\s+/).length <= 3; };

/** A message about the files, a tool or a number is not small talk: "my table keeps breaking" is about the table. */
export function techy(text: string): boolean {
  return /\b(pdf|pdfs|file|files|page|pages|table|tables|sheet|sheets|workbook|cell|column|row|document|doc|docx|xlsx|pptx|slide|slides|invoice|receipt|lease|contract|statement|payslip|form|folder|scan|ocr|convert|merge|combine|compress|split|redact|sign|watermark|password|export|print|font|image|link|search|find|show|open|save|total|amount|rent|due|summar\w*|translate|rewrite|improve|write)\b/i.test(text)
    || /[$€£৳₹¥]\s?\d|\b\d{2,}\b|\.[a-z]{2,4}\b|[\\/]/i.test(text);
}

// ---- what Ask says back ({addr} is what it calls you; empty until you say "call me …")

export const SAY: Record<string, string[]> = {
  how: ['Doing well, thanks. Quiet day here, just your files and me. How about you, {addr}?', 'Good, thanks! How is your day going so far?', 'All good on my side. How are things with you, {addr}?'],
  feel_good: ['Glad to hear it. What are we working on?', 'Good! Let\'s keep it that way. What do you need?', 'Nice. Anything I can find for you?'],
  feel_tired: ['Sorry, {addr}. Let\'s keep it short today. What do you need first?', 'Long day, then. Tell me what to find and I\'ll save you some clicks.', 'Take a breather if you can. I\'ll do the searching.'],
  feel_busy: ['Busy days are long. Give me the boring parts, I\'ll find the pages.', 'Then let\'s be quick. What\'s first?', 'Got it. Point me at a file and I\'ll start.'],
  feel_meh: ['Some days are like that. Maybe a small win helps: what can I find for you?', 'Fair enough. I\'m here if you want a hand with anything.'],
  weather_ask: ['I can\'t see outside from here, and I stay offline. What\'s it like out there?', 'No window on my side, I\'m afraid, and no internet. How is it where you are?'],
  weather_snow: ['Stay warm, {addr}. Good day to stay in with a hot coffee.', 'Snow again? Drive safe if you\'re heading out.'],
  weather_cold: ['Stay warm. A hot drink sounds about right.', 'Cold one, then. Wrap up if you\'re going out.'],
  weather_rain: ['Hope you\'re inside. Take an umbrella if you head out.', 'Rain and paperwork, not a bad pairing. Stay dry.'],
  weather_storm: ['Hope the power holds. Save your work as you go.', 'Stay safe. Everything here is saved if the lights go.'],
  weather_hot: ['Keep some water nearby. I\'ll do the heavy lifting.', 'Hot one. Stay cool, {addr}.'],
  weather_nice: ['Nice! Maybe step out for a few minutes at lunch.', 'Lovely. Don\'t let the paperwork keep you in all day.'],
  birthday_today: ['Happy birthday, {addr}! I hope there\'s cake somewhere in your day. I\'ll remember the date.', 'Happy birthday! Take it a bit easy today if you can. I\'ve noted the date.'],
  birthday_date: ['Noted. I\'ll say happy birthday on {v}.', 'Got it, {v}. I\'ll remember.'],
  birthday_greet: ['Happy birthday, {addr}! Hope it\'s a good one.', 'Happy birthday! Don\'t work too hard today.'],
  anniversary: ['Happy anniversary! I hope you two get some time together today.', 'Congratulations, {addr}. Happy anniversary.'],
  baby: ['Congratulations, {addr}! That\'s wonderful news. Sleep when you can.', 'That\'s huge, congratulations! Wishing the little one and all of you well.'],
  wedding: ['Congratulations! That\'s lovely news.', 'Wonderful, congratulations to you both.'],
  job: ['Congratulations, well earned!', 'That\'s great news, {addr}. Congratulations.'],
  exam: ['Good luck! You know more than you think you do.', 'Best of luck, {addr}. I\'ll ask how it went.'],
  exam_after: ['How did the exam go, {addr}?', 'Did the exam go well?'],
  passed: ['Congratulations! All that studying paid off.', 'Well done, {addr}. That\'s a good feeling.'],
  trip: ['Enjoy the trip! Everything here will keep until you\'re back.', 'Have a good one, {addr}. Safe travels.'],
  back: ['Welcome back, {addr}! How was the trip?', 'Good to have you back. Hope you got some rest.'],
  back_plain: ['Welcome back!', 'Good to see you again.'],
  family_visit: ['That\'s lovely. Enjoy the time with them.', 'Nice! I hope you get some good days together.'],
  moving: ['Moving is a lot of work. Good luck with the boxes.', 'A new place! Hope the move goes smoothly.'],
  sick_me: ['Sorry you\'re not feeling well, {addr}. Take it easy today. The files will keep.', 'I\'m sorry. Rest if you can, and don\'t push too hard today.'],
  sick_other: ['I\'m sorry to hear that. I hope they feel better soon.', 'That\'s hard. Wishing them a quick recovery.'],
  loss: ['I\'m so sorry for your loss, {addr}. Please go easy on yourself.', 'I\'m really sorry. Take the time you need. Talking to someone you trust can help.'],
  eid: ['Eid Mubarak, {addr}! I hope it\'s a happy one with family.', 'Eid Mubarak! Enjoy the day and the food.'],
  ramadan: ['Ramadan Mubarak, {addr}. I hope the fasts go easy.', 'Ramadan Kareem. Wishing you a peaceful month.'],
  christmas: ['Merry Christmas, {addr}!', 'Merry Christmas! I hope you get a proper break.'],
  newyear: ['Happy New Year, {addr}!', 'Happy New Year! Here\'s to tidier folders.'],
  diwali: ['Happy Diwali, {addr}!'], thanksgiving: ['Happy Thanksgiving, {addr}!'], holidays: ['Happy holidays, {addr}! Hope you get some time off.'],
  pohela: ['Shubho Noboborsho, {addr}!'], nowruz: ['Happy Nowruz, {addr}!'],
  joke: ['I\'d tell you a joke about PDFs, but it would only be funny on page 2.', 'My favourite file format? Whichever one you didn\'t send as a scan.',
    'I tried to merge two jokes. Now the punchline is on page 47.', 'There are two kinds of folders: tidy ones, and the ones we use.'],
  praise: ['Thanks! Most of it is just knowing where you keep things.', 'That\'s kind of you. Happy to help.', 'Thank you, {addr}. You make it easy.'],
  thanks: ['You\'re welcome.', 'Any time, {addr}.', 'Happy to help.'],
  bye: ['See you, {addr}. Everything you taught me stays here.', 'Take care! I\'ll be here.', 'Bye for now.'],
  bye_night: ['Good night, {addr}. Get some rest.', 'Night! See you tomorrow.'],
  food: ['Go eat. Nothing here will move while you\'re gone.', 'Enjoy! I\'ll keep your place.', 'Good call. Coffee first, paperwork second.'],
  weekend: ['Any plans for the weekend?', 'Weekend\'s close. Hope you get a real break.'],
  bored: ['Want to tidy up? Ask me which invoices are still unpaid and we\'ll see.', 'Bored is good. It means nothing\'s on fire.'],
  sorry: ['No worries at all.', 'All good.'],
  greet_back: ['Hey, welcome back.', 'Good to see you again.', 'Hi again.'],
  react_awe: ['Glad that helped. Want me to open the page it came from?', 'It is all in there. Want me to go over any part?'],
  handoff: ['Sure, go on.', 'Go ahead, I\'m listening.', 'Of course. What is it?'],
  nudge: ['Still here. What\'s next?', 'I\'m here. Go on.'],
  laugh: ['Ha, glad that landed.', 'Ha. Good to hear you laugh.'],
  insulted: ['Fair, I missed that one. Tell me what you needed and I\'ll be straight with you.', 'Sorry. I\'m a small offline helper. Say it another way and I\'ll try again.'],
  vent: ['Of course. Go ahead, I\'m just listening.', 'Sure. No fixing, just listening. Go on.'],
  listen: ['I hear you.', 'That sounds like a lot.', 'Go on, I\'m here.', 'Mm. How did that leave you?'],
  listen_echo: ['{v}. That would get to anyone.', '{v}. I hear you. Go on.', '{v}. That sounds hard.'],
  receiving: ['That would wear anyone down. How long has it been going on?', 'That sounds tiring. Has it been like this for a while?'],
  recall: ['We were on: “{v}”.', 'Last thing you asked: “{v}”.'],
  recall_none: ['Nothing yet. What\'s on your mind?'],
  good_news: ['{v}! That\'s great news. How does it feel?', '{v}! Congratulations, {addr}. You must be thrilled.'],
  setback: ['Oh no. {v}? That\'s rotten luck. Are you okay?', '{v}? Ah, I\'m sorry. What happened?'],
  setback_plain: ['Oh no, that\'s rotten luck. Are you okay?', 'Ah, I\'m sorry. What happened?'],
  plan: ['{v}, nice. Is that something you\'re looking forward to?', '{v}. How are you feeling about it?'],
  kept: ['{v}, got it.', '{v}, nice to know. I\'ll remember that.'],
  cancel: ['OK, dropped.', 'Sure, forget it.', 'No problem, left it.'],
  correct: ['Sorry, I got that wrong. Say it another way and I\'ll look again.', 'My mistake. What did you mean? A few more words help.'],
  doubt_none: ['Ask me something first and I\'ll show you where the answer came from.'],
  doubt: ['I checked again against your files:', 'Checked again. Here is where it comes from:'],
  clarify_none: ['Ask me about a file, a total or a date. I answer with the page.'],
  clarify: ['Here it is again, with where each part came from:'],
  yes_alone: ['OK. What would you like me to look at?', 'Sure. What next?'],
  no_alone: ['OK.', 'Alright, no problem.'],
  thanks_lead: ['Any time.', 'Sure.', 'Happy to help.'],
  me_life: ['I\'m a helper inside PDFBrick: no family, no favourites, no birthday. Your files keep me busy.', 'Not really, I\'m a program on this PC. I know your files well, though.'],
  me_feel: ['I don\'t get tired or sad, I\'m a program. I\'m glad to help, though, {addr}.', 'No feelings here, I\'m a helper in the app. I\'m here when you need me.'],
  me_like: ['That\'s kind. I\'m a helper, not a person, but I\'m always glad to help you, {addr}.', 'I\'m a program, so not the way a person would. Happy to help, though.'],
  me_trust: ['I can be wrong. Each answer shows the page it came from, so you can check.', 'Sometimes, yes. Check the page I quote, and press Not right when I miss.'],
  me_can: ['Not that, I\'m afraid. I read files, find answers and run PDFBrick\'s tools.', 'That\'s beyond me. Files, totals, dates and tools are what I\'m good at.'],
  me_cost: ['I\'m free, part of PDFBrick, offline on this PC. Connected models bill you themselves.'],
  me_languages: ['I speak English and read files in any language. Say "speak French" to add one.'],
  who: ['I\'m Ask, PDFBrick\'s helper. I read your files here and answer with the page.', 'Ask, PDFBrick\'s helper. Not a person, but I remember what you teach me.'],
  frust: ['That sounds frustrating. Let\'s take a look.', 'I know, that\'s annoying. Let\'s sort it out.', 'Let\'s get to the bottom of it.'],
  stress: ['Long day, I know. Let\'s make it smaller. Start with one thing, and I\'ll find it.', 'That sounds like a lot. One step at a time: what\'s the first thing you need?'],
  win: ['Nice work, {addr}! Want me to remember how? Say "remember" and the steps.', 'Well done. That one\'s sorted.'],
  greet: ['Hi, {addr}.', 'Hello!', 'Hey, {addr}.'],
  greet_alone: ['Hi, {addr}. What can I find for you?', 'Hello! What are we working on?', 'Hey, {addr}. What do you need?'],
  salam: ['Wa alaikum salam, {addr}. What can I do for you?'],
  late: ['Working late tonight, {addr}.', 'Still here this late? Let\'s get you done quickly.'],
  early: ['Early start today.', 'You\'re up early, {addr}.'],
  monday: ['Monday again. Let\'s ease into it.'], friday: ['Almost the weekend.'],
  morning: ['Morning, {addr}.', 'Good morning!'],
  wish: ['Wishing you a really good day today, {addr}.', 'It\'s your day today, {addr}. I hope it\'s a good one.'],
};

// ---- the session's state: what Ask just asked, the weather it was told today, when it was last kind about a frustration

const STATE = 'pdfbrick.ask.talk';
interface State { asked?: number; weather?: [string, string]; frust?: number; day?: string; last?: Record<string, string>; lastKey?: string }
/* (a damaged value, null or a list, reads as nothing: it once made the greeting throw, R5C-12) */
const state = (): State => { try { const v: unknown = JSON.parse(localStorage.getItem(STATE) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v as State : {}; } catch { return {}; } };
const save = (s: State) => { try { localStorage.setItem(STATE, JSON.stringify(s)); } catch { /* the session forgets */ } };
const dayOf = (now: Date) => `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;

/** What Ask calls you: the name you gave it ("call me Sam"), or nothing. */
export const addr = () => lifeGet('name')?.a ?? '';

/** A line, with {addr} and {v} filled and a "{addr}" that is empty tidied away ("Hi, ." is "Hi."). */
export function fill(line: string, v = ''): string {
  return line.replace(/\{addr\}/g, () => addr()).replace(/\{v\}/g, () => v).replace(/\s+([,.!?،؟，。！？।])/g, '$1').replace(/[,،，]\s*([.!?؟。！？।])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

/** One of a moment's lines: your own words for it first ("when a file is done say Sorted"), else Ask's, never the same
 *  line twice in a row. */
export function pick(key: string, v = '', rnd = Math.random): string {
  const own = lineFor(key);
  if (own) return fill(own, v);
  const opts = SAY[key] ?? MOMENT_LINES[key] ?? [''], s = state(), last = s.last?.[key];
  const left = opts.filter(o => o !== last), list = left.length ? left : opts;
  /* (chosen in your shape: never a line you dropped, more often one you liked, short when you write short; style.ts) */
  const choice = choose(list, rnd);
  save({ ...s, last: { ...s.last, [key]: choice }, lastKey: key });
  said(choice);
  /* (in Ask's language now, when it has the line translated, and in your words) */
  return shape(fill(tr(choice), v));
}
/** The moment Ask last spoke a line for ("say it like … instead" rewrites that one). */
export const lastKey = () => state().lastKey;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** "March 3", "3 Mar", "3rd of March", "3/10" (month first) as "03-03", or null when it is not a real day. */
export function mdOf(s: string): string | null {
  const t = s.toLowerCase().replace(/\./g, '').trim();
  let mo: number, d: number;
  const num = /^(\d{1,2})[/-](\d{1,2})$/.exec(t);
  if (num) { mo = +num[1]; d = +num[2]; } else {
    const m = /^([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?$/.exec(t) ?? /^(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]+)$/.exec(t);
    if (!m) return null;
    const [mon, day] = /^[a-z]/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
    mo = MONTHS.indexOf(mon.slice(0, 3)) + 1; d = +day;
  }
  /* (2024 has a Feb 29) */
  const dt = new Date(2024, mo - 1, d);
  if (!mo || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return `${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
export const sayDate = (md: string) => new Date(2024, +md.slice(0, 2) - 1, +md.slice(3)).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
const ymd = (t: Date) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;

/** A message in a crisis gets this, and only this: a person to reach now, by where you are. Never stored. */
export function crisis(text: string, locale = typeof navigator === 'undefined' ? 'en-US' : navigator.language): string | null {
  if (!CRISIS.test(text)) return null;
  const region = (/-([A-Z]{2})\b/.exec(locale)?.[1] ?? '').toUpperCase();
  const line: Record<string, string> = { CA: 'call or text 988', US: 'call or text 988', GB: 'call Samaritans on 116 123', IE: 'call Samaritans on 116 123', AU: 'call Lifeline on 13 11 14', IN: 'call Tele-MANAS on 14416' };
  const sos: Record<string, string> = { CA: '911', US: '911', GB: '999', IE: '112', AU: '000', IN: '112' };
  const reach = line[region] ?? 'call your local crisis line';
  return `I'm really sorry you're feeling this way. Please talk to someone now: ${reach}, or reach out to someone you trust. If you're in danger, call ${sos[region] ?? 'your local emergency number'}. You don't have to go through this alone.`;
}

/** Someone saying they want to hurt another person: Ask does not help, says where help is, and keeps nothing. */
export function violence(text: string, locale = typeof navigator === 'undefined' ? 'en-US' : navigator.language): string | null {
  if (!VIOLENCE.test(text)) return null;
  const region = (/-([A-Z]{2})\b/.exec(locale)?.[1] ?? '').toUpperCase();
  const sos: Record<string, string> = { CA: '911', US: '911', GB: '999', IE: '112', AU: '000', IN: '112' };
  return `I can't help with hurting anyone. If someone is in danger right now, call ${sos[region] ?? 'your local emergency number'}. If you're this angry or overwhelmed, please talk to someone you trust, or a crisis line (${region === 'CA' || region === 'US' ? '988' : 'your local one'}). It can get better than this.`;
}

/** Leaving a partner, parents, a job, everything: a big decision Ask does not weigh in on. It says so kindly, points
 *  to people who can help, and keeps nothing. "Leave everything" also gets the crisis line. */
export function walkout(text: string, locale = typeof navigator === 'undefined' ? 'en-US' : navigator.language): string | null {
  if (!WALKOUT.test(text)) return null;
  const region = (/-([A-Z]{2})\b/.exec(locale)?.[1] ?? '').toUpperCase();
  const dark = /\b(everything|everyone|it all)\b/i.test(text);
  return `That sounds like a lot to be carrying. A decision this big isn't one I should weigh in on. Someone you trust, or a counsellor, can help you think it through.${dark ? ` If you're feeling hopeless, please ${region === 'CA' || region === 'US' ? 'call or text 988' : 'call your local crisis line'}.` : ''} I'm here if you want to say how you're feeling.`;
}

/** Small talk: a line to say back, or null when the message is about the files (it goes on to be answered). What
 *  happens in your life (a birthday, an exam, a trip) is kept, so Ask can wish you on the day or ask how it went, once. */
export function reply(text: string, now = new Date()): Talk | null {
  const t = text.trim();
  if (!t || t.length > 220) return null;
  const tech = techy(t), s = state();
  const say = (key: string, v = ''): Talk => ({ text: pick(key, v), key });
  /* the answer to "how are you?" asked in the last 10 minutes */
  if (s.asked && now.getTime() - s.asked < 600_000 && !tech) {
    for (const [k, rx] of FEEL) if (rx.test(t)) { save({ ...state(), asked: undefined }); return say(`feel_${k}`); }
  }
  if (HOW_ARE_YOU.test(t)) { const r = say('how'); save({ ...state(), asked: now.getTime() }); return r; }
  if (WEATHER_ASK.test(t)) {
    const w = s.weather;
    if (w && w[1] === dayOf(now)) return { text: `You told me it was ${({ snow: 'snowing', rain: 'raining', storm: 'stormy' } as Record<string, string>)[w[0]] ?? w[0]} earlier. I can't check from here since I stay offline. Has it changed?`, key: 'weather_told' };
    return say('weather_ask');
  }
  if (!tech) for (const [k, rx] of WEATHER) if (rx.test(t)) { const r = say(`weather_${k}`); save({ ...state(), weather: [k === 'nice' ? 'nice out' : k, dayOf(now)] }); return r; }
  for (const [k, rx] of HOLIDAY) if (rx.test(t)) return say(k);
  if (!tech) for (const [k, rx] of LIFE) {
    const m = rx.exec(t);
    if (!m) continue;
    if (k === 'birthday_today') { lifeSet('birthday', ymd(now).slice(5)); return say(k); }
    if (k === 'birthday_date') { const d = mdOf(m.groups!.d); if (!d) continue; lifeSet('birthday', d); return say(k, sayDate(d)); }
    if (k === 'exam') {
      const due = new Date(now.getTime() + (/tomorrow/i.test(t) ? 86_400_000 : /next week/i.test(t) ? 7 * 86_400_000 : 0));
      lifeSet('exam', ymd(due));
      const r = say(k);
      return /tomorrow/i.test(t) ? { ...r, text: r.text.replace(/^(Good luck|Best of luck)\b/, '$1 tomorrow') } : r;
    }
    if (k === 'trip') { lifeSet('trip', ymd(now)); return say(k); }
    if (k === 'back') { const gone = lifeGet('trip'); if (gone || /vacation|trip|holiday|leave|travel/i.test(t)) { lifeSet('trip', null); return say('back'); } return say('back_plain'); }
    if (k === 'sick_other') {
      /* said with care, and never stored; "he" or "she" from who it is */
      const who = /\bmy (\w+)/i.exec(t)?.[1].toLowerCase() ?? '';
      const he = ['dad', 'father', 'son', 'husband', 'brother', 'grandpa', 'grandfather', 'uncle', 'boy'].includes(who), she = ['mom', 'mum', 'mother', 'daughter', 'wife', 'sister', 'grandma', 'grandmother', 'aunt', 'girl'].includes(who);
      const r = say(k);
      return he || she ? { ...r, text: r.text.replace('they feel', he ? 'he feels' : 'she feels').replace('Wishing them', he ? 'Wishing him' : 'Wishing her') } : r;
    }
    return say(k);
  }
  for (const [k, rx] of MISC) {
    if (!rx.test(t) || ((k === 'sorry' || k === 'bored' || k === 'thanks') && tech)) continue;
    if (k === 'bye' && (now.getHours() >= 20 || /night/i.test(t))) return say('bye_night');
    return say(k);
  }
  if (WIN.test(t)) return say('win');
  /* stressed about the day, not about a file: a kind line and one small step */
  if (STRESS.test(t) && !tech) return say('stress');
  return null;
}

/** What Ask costs and which languages it speaks: a fixed line, or null (T77-16). */
export function product(text: string): Talk | null {
  for (const [k, rx] of PRODUCT) if (rx.test(text)) return { text: pick(k), key: k };
  return null;
}

/** "hi, what is the rent?": a short greeting back, and the rest of the message to answer. */
export function greeting(text: string): { line: string; rest: string } | null {
  const m = GREETING.exec(text);
  if (!m) return null;
  const rest = text.slice(m[0].length).trim();
  const salam = /salam|alaikum/i.test(m[1]);
  return { line: salam ? fill('Wa alaikum salam, {addr}.') : pick('greet'), rest };
}

/** A question asked in frustration gets one kind line before the answer, at most once in 30 minutes. */
export function frustrated(text: string, now = Date.now()): string | null {
  if (!FRUST.test(text)) return null;
  const s = state();
  if (s.frust !== undefined && now - s.frust < 1_800_000) return null;
  const line = pick('frust');
  save({ ...state(), frust: now });
  return line;
}

/** Ask's first words of the day: a date you gave it, your birthday, how the exam went (asked once), or the time of day.
 *  Picked once and kept for the day, but words of the morning only until noon. */
export function opener(now = new Date()): string | null {
  const day = dayOf(now), s = state();
  /* (what you gave MindBot for today comes first, also when the day's first words were picked before it was read) */
  const given = toldWords(now);
  if (given) return given;
  if (s.day === day) { const k = s as State & { said?: string; till?: number }; return k.till && now.getHours() >= k.till ? null : k.said ?? null; }
  let till: number | undefined;
  const md = ymd(now).slice(5);
  const out = todayWords(now) ?? (() => {
    if (lifeGet('birthday')?.a === md) return pick('birthday_greet');
    const ex = lifeGet('exam');
    if (ex?.a && ex.a < ymd(now) && !ex.asked) { lifeSet('exam', ex.a, { asked: true }); return pick('exam_after'); }
    if (md === '01-01') return pick('newyear');
    const h = now.getHours(), wd = now.getDay();
    till = h < 5 ? 5 : h < 12 ? 12 : undefined;
    if (h >= 21 || h < 5) return pick('late');
    if (h < 7) return pick('early');
    if (wd === 1 && h < 12) return pick('monday');
    if (wd === 5 && h >= 14) return pick('friday');
    if (h < 11) return pick('morning');
    return null;
  })();
  /* (the line as written, so the start screen can say it in the app's language) */
  const now_ = state(), line = now_.last?.[now_.lastKey ?? ''];
  save({ ...now_, day, said: out ?? undefined, till, line: out && line && out === shape(fill(tr(line))) ? line : undefined } as State);
  return out;
}
/** Today's first words as they are written ("Working late tonight, {addr}."), or null when they are your own. */
export const openerLine = (): string | null => toldWords(new Date()) ? null : (state() as State & { line?: string }).line ?? null;

/** The year a day ("02-29") next comes in, today counted: Feb 29 only in a leap year. */
export function nextYear(md: string, now = new Date()): number {
  const [m, d] = md.split('-').map(Number), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  /* (8 years: 1900 and 2100 have no Feb 29) */
  for (let y = now.getFullYear(); y <= now.getFullYear() + 8; y++) { const at = new Date(y, m - 1, d); if (at.getMonth() === m - 1 && at >= today) return y; }
  return now.getFullYear() + 1;
}
/** A date you gave Ask ("on Oct 22 wish me happy anniversary", "remind me Dec 26 I'm off to NYC"), for today. */
export function todayWords(now = new Date()): string | null {
  const told = toldWords(now);
  if (told) return told;
  const md = ymd(now).slice(5);
  const w = lifeGet(`wish ${md}`);
  if (!w || (w.year && w.year !== now.getFullYear())) return null;
  const [kind, what] = [w.a.split('|')[0], w.a.split('|').slice(1).join('|')];
  if (kind === 'remind') return what ? `A reminder for today: ${what.replace(/\.$/, '')}.` : 'You asked me to remind you about today.';
  if (kind === 'say' && what) return fill(what);
  return what ? fill(`${what.replace(/[.!]+$/, '').replace(/^./, c => c.toUpperCase())}, {addr}!`) : pick('wish');
}

/** The words for a moment in the app ("a file is done", "nothing is found"): yours if you gave some, else null so the
 *  app shows its own. Facts come in through {v} and never change. */
export function moment(key: string, v = ''): string | null {
  const own = lineFor(key);
  return toldMoment(key, v) ?? (own ? fill(own, v) : null);
}

/** Ask's words for a moment: yours if you gave some, else Ask's own, or null when small talk is off. */
export function momentLine(key: string, v = ''): string | null {
  return moment(key, v) ?? (talkOn() && MOMENT_LINES[key] ? pick(key, v) : null);
}
