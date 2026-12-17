// Official ECCD Checklist (Child's Record 2) Materials & Administration Procedures
// Aligned with ECCD Council "How to Use the ECCD Checklist" Administration Manual.

export const DOMAIN_PREP_KITS = {
  gross_motor: {
    kitTitle: 'Gross Motor Assessment Kit',
    materials: ['Sturdy chair or low bench', 'Stairs / 2–3 steps with handrail', 'Small soft ball (rubber/plastic)', 'Open flat floor space'],
    generalNote: 'Conduct in a safe, obstacle-free space. Demonstrate movements if needed; parental report is accepted if stairs are unavailable.',
  },
  fine_motor: {
    kitTitle: 'Fine Motor Assessment Kit',
    materials: ['Small blocks or beads', 'Plastic cup / container with screw lid', 'Blank bond paper', 'Thick crayon or pencil', 'Wrapped biscuit / candy'],
    generalNote: 'Seat the child comfortably at a child-sized table. Observe grasp, hand preference, and control directly.',
  },
  self_help: {
    kitTitle: 'Self-Help Assessment Kit',
    materials: ['Finger food / snack & spoon', 'Cup & small pitcher with water', 'Child clothing (gartered shorts, sando, buttoned shirt)', 'Soap, water & towel'],
    generalNote: 'Many dressing, toileting, and bathing items may be verified via parental/caregiver report when not directly observed at the CDC.',
  },
  receptive_language: {
    kitTitle: 'Receptive Language Assessment Kit',
    materials: ['Picture cards of common objects (5+ items)', 'Small toy / block & chair or table (for preposition commands)'],
    generalNote: 'Speak clearly in the child’s home language without pointing or giving hand-gesture hints.',
  },
  expressive_language: {
    kitTitle: 'Expressive Language Assessment Kit',
    materials: ['Picture book or 5–6 common object flashcards', 'Conversational prompts about recent activities'],
    generalNote: 'Engage the child naturally during play or snack time. Count recognizable words in Filipino, English, or local dialect.',
  },
  cognitive: {
    kitTitle: 'Cognitive Assessment Kit',
    materials: ['Small toy & cloth/handkerchief', 'Colored blocks/cards (4–6 colors)', 'Shape cutouts (circle, square, triangle)', '4–6 piece simple puzzle', 'Picture cards (matching, opposites, silly/wrong pictures)', 'Upper & lower case letter cards'],
    generalNote: 'Present one task at a time on a clean table. Give clear instructions and allow 2–3 tries if the child is shy.',
  },
  social_emotional: {
    kitTitle: 'Social-Emotional Assessment Kit',
    materials: ['Soft ball & shared classroom toys', 'Group play / storytime setting', 'Parent / caregiver interview'],
    generalNote: 'Observe naturally during arrival, free play, and group games. Parental report suffices for home behaviors (e.g., chores, sibling care).',
  },
};

const EXACT_ITEM_GUIDES = {
  // Gross Motor
  'Climbs on chair or other elevated piece of furniture like a bed without help': {
    material: 'Sturdy chair / bench',
    procedure: 'Observe if child climbs onto a regular chair unaided. Parental report will suffice.',
  },
  'Walks backwards': {
    material: 'Open floor space',
    procedure: 'Demonstrate walking backwards 3–5 steps and ask the child to imitate without falling.',
  },
  'Runs without tripping or falling': {
    material: 'Open floor / play area',
    procedure: 'Ask the child to run across a short clear space (approx. 5 meters) and observe balance.',
  },
  'Walks down stairs, two feet on each step, with one hand held': {
    material: 'Stairs (at least 3 steps)',
    procedure: 'Hold one hand while child steps down placing both feet on each step. Parental report suffices if no stairs.',
  },
  'Walks upstairs holding onto a handrail, two feet on each step': {
    material: 'Stairs with handrail',
    procedure: 'Ask child to walk up holding the rail, placing both feet per step. Parental report suffices if no stairs.',
  },
  'Walks upstairs with alternate feet without holding onto a handrail': {
    material: 'Stairs',
    procedure: 'Ask child to walk upstairs using alternating feet without holding the rail. Parental report suffices.',
  },
  'Walks downstairs with alternate feet without holding onto a handrail': {
    material: 'Stairs',
    procedure: 'Ask child to walk downstairs using alternating feet without holding the rail. Parental report suffices.',
  },
  'Moves body part as directed': {
    material: 'None (verbal cue)',
    procedure: 'Ask child to raise both arms, stamp feet, or shake head without demonstrating first.',
  },
  'Jumps up': {
    material: 'Open floor space',
    procedure: 'Ask child to jump straight up with both feet leaving the floor simultaneously.',
  },
  'Throws ball overhead with direction': {
    material: 'Small soft ball',
    procedure: 'Stand 1.5–2 meters away; ask child to throw the ball overhead toward you.',
  },
  'Hops one to three steps on preferred foot': {
    material: 'Open floor space',
    procedure: 'Ask child to lift one foot and hop 1 to 3 consecutive steps on their preferred foot.',
  },
  'Jumps and turns': {
    material: 'Open floor space',
    procedure: 'Demonstrate jumping up while turning halfway around, then ask child to imitate.',
  },
  'Dances patterns/joins group movement activities': {
    material: 'Music / group song',
    procedure: 'Play a simple action song or observe during circle time if child follows rhythmic movements.',
  },

  // Fine Motor
  'Uses all five fingers to get food/toys placed on a flat surface': {
    material: 'Small toys / finger food on table',
    procedure: 'Place small objects on a flat surface and observe child grasping them with all fingers.',
  },
  'Picks up objects with thumb and index finger': {
    material: 'Small beads / cereal / paper bits',
    procedure: 'Place a tiny object on the table and observe if child uses a neat pincer grasp (thumb & index).',
  },
  'Displays a definite hand preference': {
    material: 'Crayon, spoon, or small toy',
    procedure: 'Place object at midline 3 times; note if child consistently uses the same hand.',
  },
  'Puts small objects in/out of containers': {
    material: 'Small blocks & plastic cup',
    procedure: 'Ask child to drop small blocks into the cup and take them back out cleanly.',
  },
  'Holds crayon with all the fingers of his hand making a fist (palmar grasp)': {
    material: 'Thick crayon & paper',
    procedure: 'Hand child a crayon and observe grip (credit also if child already uses mature tripod grasp).',
  },
  'Unscrews the lid of a container or unwraps food': {
    material: 'Jar with screw lid / wrapped snack',
    procedure: 'Ask child to twist open a loosely closed jar lid or unwrap a biscuit/candy wrapper.',
  },
  'Scribbles spontaneously': {
    material: 'Crayon & blank paper',
    procedure: 'Place paper and crayon in front of child and observe if child makes marks spontaneously.',
  },
  'Scribbles vertical and horizontal lines': {
    material: 'Crayon & blank paper',
    procedure: 'Demonstrate drawing a straight vertical and horizontal stroke; ask child to imitate.',
  },
  'Draws circle purposefully': {
    material: 'Pencil/crayon & blank paper',
    procedure: 'Show a drawn circle and ask child to draw one (must form a recognizable closed/near-closed loop).',
  },
  'Draws a human figure (head, eyes, trunk, arms, hands/fingers)': {
    material: 'Pencil/crayon & blank paper',
    procedure: 'Ask child to "draw a person." Credit if figure includes at least 3–4 recognizable body parts.',
  },
  'Draws a house using geometric forms': {
    material: 'Pencil/crayon & blank paper',
    procedure: 'Ask child to "draw a house." Credit if child uses basic geometric shapes (square/rectangle + triangle roof).',
  },
};

export function getItemGuide(domainKey, itemText) {
  if (EXACT_ITEM_GUIDES[itemText]) {
    return EXACT_ITEM_GUIDES[itemText];
  }

  const lower = String(itemText || '').toLowerCase();

  // Smart ECCD-aligned defaults per domain & keyword so all 122 items have accurate Material & Procedure
  if (domainKey === 'self_help') {
    if (lower.includes('spoon') || lower.includes('finger food') || lower.includes('rice') || lower.includes('meal')) {
      return { material: 'Snack / spoon & plate (or Parental Report)', procedure: 'Observe during center snack/feeding time or confirm via parental report.' };
    }
    if (lower.includes('cup') || lower.includes('drink') || lower.includes('pitcher')) {
      return { material: 'Cup / small water pitcher', procedure: 'Observe child holding cup or pouring water during snack time; parental report suffices.' };
    }
    if (lower.includes('dress') || lower.includes('pants') || lower.includes('sando') || lower.includes('button')) {
      return { material: 'Child clothing (Parental Report OK)', procedure: 'Ask parent/caregiver if child performs this dressing skill independently at home.' };
    }
    if (lower.includes('urinat') || lower.includes('bowel') || lower.includes('wash') || lower.includes('bath')) {
      return { material: 'Handwashing area / Parental Report', procedure: 'Observe handwashing at the CDC or verify toileting/bathing routine via parental report.' };
    }
    return { material: 'Daily routine / Parental Report', procedure: 'Observe during daily CDC routine or verify directly with parent/caregiver.' };
  }

  if (domainKey === 'receptive_language') {
    if (lower.includes('pictured')) {
      return { material: '5 common object picture cards', procedure: 'Lay 5 picture cards on the table and ask child to point to each named object.' };
    }
    if (lower.includes('preposition')) {
      return { material: 'Small block/toy & table/chair', procedure: 'Give verbal instruction using "on", "under", or "inside" without pointing (1-step or 2-step).' };
    }
    if (lower.includes('body parts')) {
      return { material: 'None (verbal prompt)', procedure: 'Ask child to point to 5 body parts (e.g., eyes, nose, ears, mouth, hands) on self.' };
    }
    return { material: 'Verbal prompt / family photo', procedure: 'Ask child to point to a familiar person or object when named without gesturing.' };
  }

  if (domainKey === 'expressive_language') {
    if (lower.includes('picture')) {
      return { material: 'Object flashcards / picture book', procedure: 'Show 5–6 familiar pictures one by one and ask "What is this?"' };
    }
    if (lower.includes('question') || lower.includes('experience') || lower.includes('past tense')) {
      return { material: 'Conversation / story prompt', procedure: 'Ask child about what they did yesterday or listen during natural conversation; parental report suffices.' };
    }
    return { material: 'Natural conversation / play', procedure: 'Listen to child during play and conversation (any language/dialect); parental report suffices.' };
  }

  if (domainKey === 'cognitive') {
    if (lower.includes('color')) {
      return { material: 'Colored blocks / cards (4–6 colors)', procedure: 'Place colored objects on the table and ask child to match or name the colors.' };
    }
    if (lower.includes('shape') || lower.includes('copies')) {
      return { material: 'Shape cards & pencil/paper', procedure: 'Show basic shapes (circle, square, triangle) and ask child to sort or copy them.' };
    }
    if (lower.includes('puzzle')) {
      return { material: '4–6 piece simple picture puzzle', procedure: 'Scatter puzzle pieces in front of child and ask them to assemble the complete picture.' };
    }
    if (lower.includes('letter')) {
      return { material: 'Upper & lower case letter cards', procedure: 'Present 4–5 pairs of letters and ask child to match identical upper/lower case letters.' };
    }
    if (lower.includes('silly') || lower.includes('wrong')) {
      return { material: 'Picture card with absurd detail', procedure: 'Show a picture with something wrong (e.g., car with square wheels) and ask what looks funny.' };
    }
    if (lower.includes('size') || lower.includes('sort') || lower.includes('match')) {
      return { material: 'Assorted blocks / graduated objects', procedure: 'Place mixed objects on the table and ask child to match, sort, or order smallest to biggest.' };
    }
    if (lower.includes('hidden') || lower.includes('fallen')) {
      return { material: 'Small toy & cloth', procedure: 'Drop or hide a small toy under a cloth while child watches; observe if child searches for it.' };
    }
    if (lower.includes('left and right')) {
      return { material: 'None (verbal prompt)', procedure: 'Ask child to raise their right hand and point to their left foot/ear.' };
    }
    return { material: 'Picture cards / verbal Q&A', procedure: 'Ask the child directly using clear, simple prompts in their home language.' };
  }

  if (domainKey === 'social_emotional') {
    if (lower.includes('ball')) {
      return { material: 'Soft rubber ball', procedure: 'Roll the ball gently to the child and observe if child rolls it back interactively.' };
    }
    if (lower.includes('toy') || lower.includes('game') || lower.includes('turn') || lower.includes('cooperate')) {
      return { material: 'Classroom toys / group play', procedure: 'Observe child interacting with classmates during free play or group games; parental report suffices.' };
    }
    return { material: 'Classroom observation / Parental Report', procedure: 'Observe during daily CDC interactions or confirm typical behavior with parent/caregiver.' };
  }

  return { material: 'Standard ECCD observation', procedure: 'Observe child directly during class activity; parental report is accepted if not observed.' };
}
