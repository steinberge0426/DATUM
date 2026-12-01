/* Original exercise library content for seeding. Weights are not stored here. */
import type { Equipment, Experience, MuscleGroup, TrackingType } from "../../src/server/db/schema";

export type SeedExercise = {
  slug: string;
  name: string;
  equipment: Equipment;
  pattern:
    | "horizontal_push"
    | "vertical_push"
    | "horizontal_pull"
    | "vertical_pull"
    | "squat"
    | "hinge"
    | "lunge"
    | "isolation_upper"
    | "isolation_lower"
    | "core"
    | "carry"
    | "conditioning";
  region: "upper" | "lower" | "core" | "full";
  primary: MuscleGroup[];
  secondary?: MuscleGroup[];
  difficulty: Experience;
  tracking?: TrackingType;
  description: string;
  steps: string[];
  cues: string[];
  mistakes: string[];
};

export const EXERCISES: SeedExercise[] = [
  // ---------------- Chest ----------------
  {
    slug: "barbell-bench-press", name: "Barbell Bench Press", equipment: "barbell", pattern: "horizontal_push", region: "upper",
    primary: ["chest"], secondary: ["triceps", "front_delts"], difficulty: "intermediate",
    description: "The benchmark horizontal press. Builds chest, front delts and triceps with heavy, measurable loads.",
    steps: ["Lie with eyes under the bar, feet flat and planted.", "Squeeze shoulder blades together and down; grip just outside shoulder width.", "Unrack, lower the bar under control to the lower chest.", "Press up and slightly back toward the rack until the elbows lock."],
    cues: ["Bend the bar apart to keep the upper back tight", "Touch the same spot every rep", "Drive through the floor, not off the bench"],
    mistakes: ["Bouncing the bar off the chest", "Flaring elbows to 90° at the bottom", "Hips lifting off the bench"],
  },
  {
    slug: "incline-barbell-bench-press", name: "Incline Barbell Bench Press", equipment: "barbell", pattern: "horizontal_push", region: "upper",
    primary: ["chest", "front_delts"], secondary: ["triceps"], difficulty: "intermediate",
    description: "A 30–45° press that shifts emphasis toward the upper chest.",
    steps: ["Set the bench to 30–45°.", "Retract the shoulder blades and plant the feet.", "Lower the bar to the upper chest just under the collarbones.", "Press straight up over the shoulders."],
    cues: ["Keep the chest proud", "Wrists stacked over elbows"], mistakes: ["Bench set too steep, turning it into a shoulder press", "Losing upper-back tightness at lockout"],
  },
  {
    slug: "dumbbell-bench-press", name: "Dumbbell Bench Press", equipment: "dumbbell", pattern: "horizontal_push", region: "upper",
    primary: ["chest"], secondary: ["triceps", "front_delts"], difficulty: "beginner",
    description: "A flat press with a longer range of motion and independent arms.",
    steps: ["Sit with dumbbells on your thighs, then lie back and bring them to chest level.", "Set the shoulder blades back and down.", "Lower until the dumbbells are level with the chest.", "Press up and slightly in without clanging the bells."],
    cues: ["Forearms vertical at the bottom", "Control the stretch"], mistakes: ["Cutting the range short", "Letting the shoulders roll forward at the top"],
  },
  {
    slug: "incline-dumbbell-press", name: "Incline Dumbbell Press", equipment: "dumbbell", pattern: "horizontal_push", region: "upper",
    primary: ["chest", "front_delts"], secondary: ["triceps"], difficulty: "beginner",
    description: "Upper-chest builder that is easy on the shoulders and simple to progress.",
    steps: ["Set the bench to around 30°.", "Kick the dumbbells up and set your shoulder blades.", "Lower to the sides of the upper chest.", "Press up over the shoulders."],
    cues: ["Elbows about 45° from the torso", "Pause briefly in the stretch"], mistakes: ["Over-arching to turn it into a flat press", "Rushing the eccentric"],
  },
  {
    slug: "machine-chest-press", name: "Machine Chest Press", equipment: "machine", pattern: "horizontal_push", region: "upper",
    primary: ["chest"], secondary: ["triceps", "front_delts"], difficulty: "beginner",
    description: "A stable press that lets you push close to failure safely.",
    steps: ["Adjust the seat so the handles line up with mid-chest.", "Set your back against the pad with shoulder blades pinned.", "Press until the arms are nearly straight.", "Return slowly until you feel a stretch."],
    cues: ["Keep the shoulders down", "Smooth tempo both ways"], mistakes: ["Seat too high or low", "Letting the weight stack slam"],
  },
  {
    slug: "smith-machine-bench-press", name: "Smith Machine Bench Press", equipment: "smith_machine", pattern: "horizontal_push", region: "upper",
    primary: ["chest"], secondary: ["triceps", "front_delts"], difficulty: "beginner",
    description: "A fixed-path bench press that removes balance demands.",
    steps: ["Position the bench so the bar touches the lower chest.", "Unhook the bar with a firm grip.", "Lower to the chest under control.", "Press to lockout and re-hook when done."],
    cues: ["Same setup as the free bench", "Use the safeties"], mistakes: ["Bench placed so the bar path is too high on the chest"],
  },
  {
    slug: "cable-fly", name: "Cable Fly", equipment: "cable", pattern: "isolation_upper", region: "upper",
    primary: ["chest"], secondary: ["front_delts"], difficulty: "beginner",
    description: "Constant-tension chest isolation through a full stretch.",
    steps: ["Set pulleys at shoulder height and take a split stance.", "With a soft bend in the elbows, open the arms wide.", "Bring the handles together in front of the chest.", "Return slowly to a deep stretch."],
    cues: ["Hug a barrel", "Lead with the elbows"], mistakes: ["Turning it into a press", "Shrugging the shoulders"],
  },
  {
    slug: "push-up", name: "Push-Up", equipment: "bodyweight", pattern: "horizontal_push", region: "upper",
    primary: ["chest"], secondary: ["triceps", "front_delts", "abs"], difficulty: "beginner", tracking: "bodyweight_reps",
    description: "The foundational bodyweight press.",
    steps: ["Hands just outside shoulder width, body in a straight line.", "Lower until the chest is a fist from the floor.", "Press back up while keeping the hips in line."],
    cues: ["Squeeze glutes and brace", "Screw hands into the floor"], mistakes: ["Sagging hips", "Half reps"],
  },
  {
    slug: "dip", name: "Parallel Bar Dip", equipment: "bodyweight", pattern: "vertical_push", region: "upper",
    primary: ["chest", "triceps"], secondary: ["front_delts"], difficulty: "intermediate", tracking: "bodyweight_reps",
    description: "A heavy compound press for lower chest and triceps.",
    steps: ["Support yourself on the bars with straight arms.", "Lean slightly forward and lower until the shoulders are just below the elbows.", "Press back to lockout."],
    cues: ["Shoulders down and back", "Controlled depth"], mistakes: ["Dropping too deep with rounded shoulders", "Kipping"],
  },

  // ---------------- Back ----------------
  {
    slug: "pull-up", name: "Pull-Up", equipment: "pullup_bar", pattern: "vertical_pull", region: "upper",
    primary: ["lats"], secondary: ["biceps", "rear_delts", "traps"], difficulty: "intermediate", tracking: "bodyweight_reps",
    description: "Bodyweight vertical pull — a direct measure of relative upper-body strength.",
    steps: ["Hang from the bar with an overhand grip slightly wider than shoulders.", "Pull the shoulder blades down to start.", "Drive the elbows toward your ribs until the chin clears the bar.", "Lower to a full hang."],
    cues: ["Chest to the bar", "Legs quiet"], mistakes: ["Kipping", "Stopping short of a full hang"],
  },
  {
    slug: "chin-up", name: "Chin-Up", equipment: "pullup_bar", pattern: "vertical_pull", region: "upper",
    primary: ["lats", "biceps"], secondary: ["rear_delts"], difficulty: "intermediate", tracking: "bodyweight_reps",
    description: "Underhand vertical pull with more biceps involvement.",
    steps: ["Hang with a shoulder-width underhand grip.", "Pull until the chin clears the bar.", "Lower under control to a dead hang."],
    cues: ["Elbows to hips"], mistakes: ["Craning the neck to reach the bar"],
  },
  {
    slug: "lat-pulldown", name: "Lat Pulldown", equipment: "cable", pattern: "vertical_pull", region: "upper",
    primary: ["lats"], secondary: ["biceps", "rear_delts"], difficulty: "beginner",
    description: "A loadable vertical pull for building the lats at any strength level.",
    steps: ["Set the thigh pad snug and grab the bar wider than shoulders.", "Lean back slightly and pull the bar to the upper chest.", "Return until the arms are straight and the lats stretch."],
    cues: ["Pull with the elbows", "Keep the chest up"], mistakes: ["Leaning far back and rowing", "Pulling behind the neck"],
  },
  {
    slug: "barbell-row", name: "Barbell Row", equipment: "barbell", pattern: "horizontal_pull", region: "upper",
    primary: ["back", "lats"], secondary: ["rear_delts", "biceps", "lower_back"], difficulty: "intermediate",
    description: "A heavy hinge-position row that builds the whole upper back.",
    steps: ["Hinge to about 45° with a flat back and the bar at the knees.", "Brace hard and row the bar to the lower ribs.", "Lower under control without changing torso angle."],
    cues: ["Lead with the elbows", "Torso angle stays fixed"], mistakes: ["Standing up as you row", "Jerking the weight with the hips"],
  },
  {
    slug: "dumbbell-row", name: "One-Arm Dumbbell Row", equipment: "dumbbell", pattern: "horizontal_pull", region: "upper",
    primary: ["lats", "back"], secondary: ["biceps", "rear_delts"], difficulty: "beginner",
    description: "Supported unilateral row with a big range of motion.",
    steps: ["Place one hand and knee on a bench, back flat.", "Row the dumbbell toward the hip.", "Lower to a full stretch."],
    cues: ["Pull to the back pocket", "Do not rotate the torso"], mistakes: ["Twisting to lift heavier", "Shrugging"],
  },
  {
    slug: "seated-cable-row", name: "Seated Cable Row", equipment: "cable", pattern: "horizontal_pull", region: "upper",
    primary: ["back"], secondary: ["lats", "biceps", "rear_delts"], difficulty: "beginner",
    description: "A stable horizontal row for mid-back thickness.",
    steps: ["Sit tall with feet on the platform and knees soft.", "Row the handle to the lower ribs.", "Let the shoulder blades travel forward on the return."],
    cues: ["Chest tall", "Squeeze, then reach"], mistakes: ["Rocking the torso back and forth"],
  },
  {
    slug: "chest-supported-row", name: "Chest-Supported Row", equipment: "machine", pattern: "horizontal_pull", region: "upper",
    primary: ["back"], secondary: ["rear_delts", "biceps"], difficulty: "beginner",
    description: "Removes lower-back fatigue so the upper back can work hard.",
    steps: ["Set the chest pad so the handles are at arm's length.", "Row the elbows back.", "Return to a full stretch."],
    cues: ["Chest stays on the pad"], mistakes: ["Lifting the chest to cheat reps"],
  },
  {
    slug: "face-pull", name: "Face Pull", equipment: "cable", pattern: "isolation_upper", region: "upper",
    primary: ["rear_delts"], secondary: ["traps", "back"], difficulty: "beginner",
    description: "Rear delt and upper-back work that keeps shoulders healthy.",
    steps: ["Set a rope at upper-chest height.", "Pull toward the face, separating the rope ends.", "Finish with the hands beside the ears."],
    cues: ["Thumbs back", "Elbows high"], mistakes: ["Using momentum", "Pulling to the chest"],
  },

  // ---------------- Shoulders ----------------
  {
    slug: "overhead-press", name: "Standing Overhead Press", equipment: "barbell", pattern: "vertical_push", region: "upper",
    primary: ["front_delts", "shoulders"], secondary: ["triceps", "side_delts", "abs"], difficulty: "intermediate",
    description: "Strict standing barbell press for shoulder strength and trunk stability.",
    steps: ["Bar on the front delts, grip just outside shoulders.", "Brace the trunk and squeeze the glutes.", "Press straight up, moving the head back then through.", "Lock out over the mid-foot."],
    cues: ["Ribs down", "Bar path straight up"], mistakes: ["Leaning back into a standing incline press", "Pressing the bar forward"],
  },
  {
    slug: "seated-dumbbell-press", name: "Seated Dumbbell Shoulder Press", equipment: "dumbbell", pattern: "vertical_push", region: "upper",
    primary: ["front_delts", "shoulders"], secondary: ["triceps", "side_delts"], difficulty: "beginner",
    description: "Supported overhead press with a natural arm path.",
    steps: ["Sit with the bench upright and dumbbells at shoulder height.", "Press up until arms are straight.", "Lower until the hands are near the ears."],
    cues: ["Elbows slightly forward"], mistakes: ["Arching off the pad"],
  },
  {
    slug: "lateral-raise", name: "Dumbbell Lateral Raise", equipment: "dumbbell", pattern: "isolation_upper", region: "upper",
    primary: ["side_delts"], difficulty: "beginner",
    description: "Isolation for the side delts, the key to shoulder width.",
    steps: ["Stand tall with dumbbells at the sides.", "Raise the arms out to shoulder height with soft elbows.", "Lower slowly."],
    cues: ["Lead with the elbows", "Think out, not up"], mistakes: ["Swinging", "Shrugging the traps"],
  },
  {
    slug: "cable-lateral-raise", name: "Cable Lateral Raise", equipment: "cable", pattern: "isolation_upper", region: "upper",
    primary: ["side_delts"], difficulty: "beginner",
    description: "Lateral raise with tension at the bottom of the range.",
    steps: ["Stand side-on to a low pulley holding the handle across the body.", "Raise the arm out to shoulder height.", "Lower under control."],
    cues: ["Slight forward lean"], mistakes: ["Rotating the torso"],
  },
  {
    slug: "reverse-pec-deck", name: "Reverse Pec Deck", equipment: "machine", pattern: "isolation_upper", region: "upper",
    primary: ["rear_delts"], secondary: ["traps"], difficulty: "beginner",
    description: "Machine isolation for the rear delts.",
    steps: ["Face the pad and grip the handles at shoulder height.", "Sweep the arms back in an arc.", "Return with control."],
    cues: ["Push wide, not back"], mistakes: ["Squeezing the shoulder blades instead of moving the arms"],
  },

  // ---------------- Arms ----------------
  {
    slug: "barbell-curl", name: "Barbell Curl", equipment: "barbell", pattern: "isolation_upper", region: "upper",
    primary: ["biceps"], secondary: ["forearms"], difficulty: "beginner",
    description: "The classic loaded biceps curl.",
    steps: ["Stand tall with a shoulder-width underhand grip.", "Curl the bar up without moving the elbows forward.", "Lower to full extension."],
    cues: ["Elbows pinned"], mistakes: ["Leaning back to swing the bar"],
  },
  {
    slug: "incline-dumbbell-curl", name: "Incline Dumbbell Curl", equipment: "dumbbell", pattern: "isolation_upper", region: "upper",
    primary: ["biceps"], difficulty: "beginner",
    description: "Curl from a stretched position for long-head emphasis.",
    steps: ["Lie back on a 45–60° bench with arms hanging.", "Curl without letting the elbows drift forward.", "Lower to a full stretch."],
    cues: ["Let the arms hang behind you"], mistakes: ["Shortening the range"],
  },
  {
    slug: "hammer-curl", name: "Hammer Curl", equipment: "dumbbell", pattern: "isolation_upper", region: "upper",
    primary: ["biceps", "forearms"], difficulty: "beginner",
    description: "Neutral-grip curl for the brachialis and forearms.",
    steps: ["Hold dumbbells with palms facing each other.", "Curl up keeping the neutral grip.", "Lower slowly."],
    cues: ["Thumbs up"], mistakes: ["Swinging the torso"],
  },
  {
    slug: "triceps-pushdown", name: "Cable Triceps Pushdown", equipment: "cable", pattern: "isolation_upper", region: "upper",
    primary: ["triceps"], difficulty: "beginner",
    description: "Simple, joint-friendly triceps isolation.",
    steps: ["Grab a rope or bar at a high pulley.", "With elbows at your sides, extend fully.", "Return until the forearms pass parallel."],
    cues: ["Elbows stay still", "Spread the rope at the bottom"], mistakes: ["Leaning over the weight"],
  },
  {
    slug: "overhead-triceps-extension", name: "Overhead Cable Triceps Extension", equipment: "cable", pattern: "isolation_upper", region: "upper",
    primary: ["triceps"], difficulty: "beginner",
    description: "Trains the triceps long head in a deep stretch.",
    steps: ["Face away from a pulley with the rope behind your head.", "Extend the arms overhead.", "Lower into a deep stretch."],
    cues: ["Elbows point forward"], mistakes: ["Flaring the elbows wide"],
  },
  {
    slug: "skull-crusher", name: "EZ-Bar Skull Crusher", equipment: "barbell", pattern: "isolation_upper", region: "upper",
    primary: ["triceps"], difficulty: "intermediate",
    description: "Lying triceps extension with an EZ bar.",
    steps: ["Lie on a bench holding the bar over the shoulders.", "Bend the elbows to lower the bar behind the head.", "Extend back to the start."],
    cues: ["Arms angled slightly back"], mistakes: ["Elbows drifting outward"],
  },

  // ---------------- Legs ----------------
  {
    slug: "back-squat", name: "Back Squat", equipment: "barbell", pattern: "squat", region: "lower",
    primary: ["quads", "glutes"], secondary: ["adductors", "lower_back", "abs"], difficulty: "intermediate",
    description: "The primary lower-body strength lift.",
    steps: ["Bar on the upper back, feet about shoulder width.", "Big breath, brace, and break at the hips and knees together.", "Descend until the hip crease is at or below the knee.", "Drive up through the mid-foot."],
    cues: ["Knees track over toes", "Chest and hips rise together"], mistakes: ["Heels lifting", "Knees caving in"],
  },
  {
    slug: "front-squat", name: "Front Squat", equipment: "barbell", pattern: "squat", region: "lower",
    primary: ["quads"], secondary: ["glutes", "abs", "back"], difficulty: "advanced",
    description: "Upright squat with the bar on the front delts — quad dominant.",
    steps: ["Bar on the front delts, elbows high.", "Squat straight down, staying upright.", "Drive up leading with the elbows."],
    cues: ["Elbows up", "Sit between the heels"], mistakes: ["Elbows dropping and the bar rolling forward"],
  },
  {
    slug: "leg-press", name: "Leg Press", equipment: "machine", pattern: "squat", region: "lower",
    primary: ["quads"], secondary: ["glutes", "adductors"], difficulty: "beginner",
    description: "High-load quad work without spinal loading.",
    steps: ["Feet shoulder width in the middle of the platform.", "Release the safeties and lower until knees reach ~90° or deeper.", "Press back without locking the knees hard."],
    cues: ["Lower back stays on the pad"], mistakes: ["Hips rolling off the seat at the bottom"],
  },
  {
    slug: "hack-squat", name: "Hack Squat", equipment: "machine", pattern: "squat", region: "lower",
    primary: ["quads"], secondary: ["glutes"], difficulty: "beginner",
    description: "Machine squat that lets the quads work through a deep range.",
    steps: ["Shoulders under the pads, feet mid-platform.", "Descend deep under control.", "Drive up through the whole foot."],
    cues: ["Control the bottom"], mistakes: ["Bouncing out of the hole"],
  },
  {
    slug: "goblet-squat", name: "Goblet Squat", equipment: "dumbbell", pattern: "squat", region: "lower",
    primary: ["quads", "glutes"], secondary: ["abs"], difficulty: "beginner",
    description: "Front-loaded squat that teaches good squat mechanics.",
    steps: ["Hold a dumbbell vertically at your chest.", "Squat between your knees, staying tall.", "Stand up by driving the floor away."],
    cues: ["Elbows inside the knees at the bottom"], mistakes: ["Letting the chest collapse"],
  },
  {
    slug: "bulgarian-split-squat", name: "Bulgarian Split Squat", equipment: "dumbbell", pattern: "lunge", region: "lower",
    primary: ["quads", "glutes"], secondary: ["adductors"], difficulty: "intermediate",
    description: "Rear-foot-elevated single-leg squat.",
    steps: ["Rear foot on a bench, front foot about two feet ahead.", "Lower straight down until the back knee nears the floor.", "Drive up through the front foot."],
    cues: ["Slight forward lean for glutes"], mistakes: ["Front foot too close to the bench"],
  },
  {
    slug: "walking-lunge", name: "Walking Lunge", equipment: "dumbbell", pattern: "lunge", region: "lower",
    primary: ["quads", "glutes"], secondary: ["hamstrings", "adductors"], difficulty: "beginner",
    description: "Alternating lunges for legs and conditioning.",
    steps: ["Step forward and lower the back knee toward the floor.", "Drive through the front foot to step into the next rep."],
    cues: ["Tall torso"], mistakes: ["Short steps that overload the knee"],
  },
  {
    slug: "romanian-deadlift", name: "Romanian Deadlift", equipment: "barbell", pattern: "hinge", region: "lower",
    primary: ["hamstrings", "glutes"], secondary: ["lower_back", "forearms"], difficulty: "intermediate",
    description: "Top-down hinge that loads the hamstrings in a long stretch.",
    steps: ["Stand with the bar at the hips, knees soft.", "Push the hips back, sliding the bar down the thighs.", "Stop when the hamstrings are fully stretched.", "Drive the hips forward to stand."],
    cues: ["Bar stays against the legs", "Neutral spine"], mistakes: ["Turning it into a squat", "Rounding the lower back"],
  },
  {
    slug: "deadlift", name: "Conventional Deadlift", equipment: "barbell", pattern: "hinge", region: "lower",
    primary: ["hamstrings", "glutes", "lower_back"], secondary: ["traps", "forearms", "quads"], difficulty: "intermediate",
    description: "The heaviest pull from the floor — a whole-body strength test.",
    steps: ["Mid-foot under the bar, grip just outside the legs.", "Bring the shins to the bar and set a flat back.", "Push the floor away, keeping the bar close.", "Lock out by squeezing the glutes."],
    cues: ["Pull the slack out first", "Bar drags up the legs"], mistakes: ["Hips shooting up first", "Hyperextending at lockout"],
  },
  {
    slug: "trap-bar-deadlift", name: "Trap Bar Deadlift", equipment: "barbell", pattern: "hinge", region: "lower",
    primary: ["quads", "glutes", "hamstrings"], secondary: ["traps", "lower_back"], difficulty: "beginner",
    description: "Hybrid squat–hinge pull that is easier to learn and load.",
    steps: ["Stand centered in the trap bar.", "Grip the handles, chest up, back flat.", "Stand up tall by pushing the floor away."],
    cues: ["Chest up"], mistakes: ["Rounding the back off the floor"],
  },
  {
    slug: "hip-thrust", name: "Barbell Hip Thrust", equipment: "barbell", pattern: "hinge", region: "lower",
    primary: ["glutes"], secondary: ["hamstrings"], difficulty: "beginner",
    description: "Direct glute loading at full hip extension.",
    steps: ["Upper back on a bench, bar across the hips.", "Drive through the heels to lift the hips.", "Pause with hips extended, then lower."],
    cues: ["Chin tucked", "Ribs down at the top"], mistakes: ["Arching the lower back instead of extending the hips"],
  },
  {
    slug: "leg-curl", name: "Seated Leg Curl", equipment: "machine", pattern: "isolation_lower", region: "lower",
    primary: ["hamstrings"], difficulty: "beginner",
    description: "Hamstring isolation from a stretched hip position.",
    steps: ["Adjust the pad above the heels and lock the thigh pad.", "Curl the heels under you.", "Return slowly to full extension."],
    cues: ["Lean forward slightly for more stretch"], mistakes: ["Letting the hips rise off the seat"],
  },
  {
    slug: "lying-leg-curl", name: "Lying Leg Curl", equipment: "machine", pattern: "isolation_lower", region: "lower",
    primary: ["hamstrings"], secondary: ["calves"], difficulty: "beginner",
    description: "Prone hamstring curl.",
    steps: ["Lie face down with the pad above the heels.", "Curl toward the glutes.", "Lower under control."],
    cues: ["Hips pressed into the pad"], mistakes: ["Lifting the hips to finish the rep"],
  },
  {
    slug: "leg-extension", name: "Leg Extension", equipment: "machine", pattern: "isolation_lower", region: "lower",
    primary: ["quads"], difficulty: "beginner",
    description: "Quad isolation, ideal for high-effort techniques like myo-reps.",
    steps: ["Align the knee with the machine pivot.", "Extend the legs fully.", "Lower slowly."],
    cues: ["Squeeze at the top"], mistakes: ["Swinging the weight up"],
  },
  {
    slug: "standing-calf-raise", name: "Standing Calf Raise", equipment: "machine", pattern: "isolation_lower", region: "lower",
    primary: ["calves"], difficulty: "beginner",
    description: "Straight-knee calf work through a full range.",
    steps: ["Balls of the feet on the platform, shoulders under the pads.", "Lower into a deep stretch.", "Rise as high as possible."],
    cues: ["Pause in the stretch"], mistakes: ["Bouncing through short reps"],
  },
  {
    slug: "seated-calf-raise", name: "Seated Calf Raise", equipment: "machine", pattern: "isolation_lower", region: "lower",
    primary: ["calves"], difficulty: "beginner",
    description: "Bent-knee calf raise emphasising the soleus.",
    steps: ["Sit with the pad on the lower thighs.", "Lower the heels fully.", "Press up onto the toes."],
    cues: ["Full range"], mistakes: ["Rushing"],
  },
  {
    slug: "adductor-machine", name: "Hip Adduction Machine", equipment: "machine", pattern: "isolation_lower", region: "lower",
    primary: ["adductors"], difficulty: "beginner",
    description: "Inner-thigh strength for squat stability.",
    steps: ["Sit with the pads on the inner knees.", "Squeeze the legs together.", "Return slowly."],
    cues: ["Sit tall"], mistakes: ["Using momentum"],
  },

  // ---------------- Core ----------------
  {
    slug: "plank", name: "Plank", equipment: "bodyweight", pattern: "core", region: "core",
    primary: ["abs"], secondary: ["obliques"], difficulty: "beginner", tracking: "duration",
    description: "Isometric trunk bracing.",
    steps: ["Forearms under shoulders, body in a straight line.", "Brace and hold."],
    cues: ["Squeeze glutes", "Push the floor away"], mistakes: ["Hips sagging", "Holding the breath"],
  },
  {
    slug: "hanging-leg-raise", name: "Hanging Leg Raise", equipment: "pullup_bar", pattern: "core", region: "core",
    primary: ["abs"], secondary: ["obliques"], difficulty: "intermediate", tracking: "reps",
    description: "Hanging trunk flexion for the lower abs.",
    steps: ["Hang from a bar.", "Curl the pelvis up and raise the legs.", "Lower without swinging."],
    cues: ["Tilt the pelvis"], mistakes: ["Swinging for momentum"],
  },
  {
    slug: "cable-crunch", name: "Cable Crunch", equipment: "cable", pattern: "core", region: "core",
    primary: ["abs"], difficulty: "beginner",
    description: "Loaded spinal flexion for the abs.",
    steps: ["Kneel facing a high pulley with a rope at the head.", "Crunch the ribs toward the hips.", "Return to a stretch."],
    cues: ["Move the spine, not the hips"], mistakes: ["Sitting back on the heels"],
  },
  {
    slug: "pallof-press", name: "Pallof Press", equipment: "cable", pattern: "core", region: "core",
    primary: ["obliques", "abs"], difficulty: "beginner",
    description: "Anti-rotation core stability.",
    steps: ["Stand side-on to a pulley at chest height.", "Press the handle straight out and hold.", "Return to the chest."],
    cues: ["Resist the twist"], mistakes: ["Rotating toward the stack"],
  },
  {
    slug: "farmers-carry", name: "Farmer's Carry", equipment: "dumbbell", pattern: "carry", region: "full",
    primary: ["forearms", "traps"], secondary: ["abs", "glutes"], difficulty: "beginner", tracking: "distance",
    description: "Loaded carry for grip, trunk and work capacity.",
    steps: ["Pick up heavy dumbbells.", "Walk tall with short, quick steps for the set distance."],
    cues: ["Shoulders packed"], mistakes: ["Leaning to one side"],
  },

  // ---------------- Conditioning / athletic ----------------
  {
    slug: "rowing-machine", name: "Rowing Machine", equipment: "machine", pattern: "conditioning", region: "full",
    primary: ["cardio"], secondary: ["back", "quads"], difficulty: "beginner", tracking: "calories",
    description: "Low-impact full-body conditioning.",
    steps: ["Strap in and grip the handle.", "Drive with the legs, then lean back and pull.", "Return arms, body, then legs."],
    cues: ["Legs, body, arms"], mistakes: ["Pulling with the arms first"],
  },
  {
    slug: "assault-bike", name: "Air Bike", equipment: "machine", pattern: "conditioning", region: "full",
    primary: ["cardio"], difficulty: "beginner", tracking: "calories",
    description: "Fan bike intervals for conditioning.",
    steps: ["Push and pull the handles while pedalling.", "Hold the target pace for the interval."],
    cues: ["Even pace"], mistakes: ["Sprinting the first ten seconds and fading"],
  },
  {
    slug: "kettlebell-swing", name: "Kettlebell Swing", equipment: "kettlebell", pattern: "hinge", region: "full",
    primary: ["glutes", "hamstrings"], secondary: ["lower_back", "forearms"], difficulty: "intermediate",
    description: "Explosive hip hinge for power and conditioning.",
    steps: ["Hike the bell back between the legs.", "Snap the hips forward to float the bell to chest height.", "Let it fall and hinge again."],
    cues: ["Hips, not arms"], mistakes: ["Squatting the swing"],
  },
  {
    slug: "box-jump", name: "Box Jump", equipment: "bodyweight", pattern: "squat", region: "lower",
    primary: ["quads", "glutes"], secondary: ["calves"], difficulty: "intermediate", tracking: "reps",
    description: "Low-fatigue lower-body power.",
    steps: ["Stand a short distance from the box.", "Swing the arms and jump, landing softly.", "Step down."],
    cues: ["Land quietly"], mistakes: ["Jumping down repeatedly"],
  },
  {
    slug: "dumbbell-romanian-deadlift", name: "Dumbbell Romanian Deadlift", equipment: "dumbbell", pattern: "hinge", region: "lower",
    primary: ["hamstrings", "glutes"], secondary: ["lower_back"], difficulty: "beginner",
    description: "RDL with dumbbells — great for home training.",
    steps: ["Hold dumbbells at the thighs.", "Hinge back until the hamstrings stretch.", "Stand by driving the hips through."],
    cues: ["Soft knees"], mistakes: ["Rounding to reach lower"],
  },
  {
    slug: "dumbbell-floor-press", name: "Dumbbell Floor Press", equipment: "dumbbell", pattern: "horizontal_push", region: "upper",
    primary: ["chest", "triceps"], difficulty: "beginner",
    description: "Bench-free press with a built-in stopping point.",
    steps: ["Lie on the floor with knees bent.", "Lower until the upper arms touch the floor.", "Press up."],
    cues: ["Pause on the floor"], mistakes: ["Bouncing the elbows"],
  },
  {
    slug: "band-pull-apart", name: "Band Pull-Apart", equipment: "bands", pattern: "isolation_upper", region: "upper",
    primary: ["rear_delts"], secondary: ["traps"], difficulty: "beginner", tracking: "reps",
    description: "Simple rear delt and posture work.",
    steps: ["Hold a band at shoulder height.", "Pull it apart to the chest.", "Return slowly."],
    cues: ["Straight arms"], mistakes: ["Shrugging"],
  },
];

/** Curated substitutions: [exercise, substitute, note]. */
export const SUBSTITUTIONS: [string, string, string][] = [
  ["barbell-bench-press", "dumbbell-bench-press", "Same pattern, more range"],
  ["barbell-bench-press", "machine-chest-press", "Stable, easy to push hard"],
  ["barbell-bench-press", "smith-machine-bench-press", "Fixed bar path"],
  ["barbell-bench-press", "dumbbell-floor-press", "No bench available"],
  ["incline-barbell-bench-press", "incline-dumbbell-press", "Dumbbell version"],
  ["incline-dumbbell-press", "incline-barbell-bench-press", "Barbell version"],
  ["incline-dumbbell-press", "machine-chest-press", "Machine option"],
  ["dumbbell-bench-press", "barbell-bench-press", "Barbell version"],
  ["dumbbell-bench-press", "machine-chest-press", "Machine option"],
  ["cable-fly", "dumbbell-bench-press", "No cable station"],
  ["pull-up", "lat-pulldown", "Loadable at any strength"],
  ["pull-up", "chin-up", "Underhand grip"],
  ["lat-pulldown", "pull-up", "Bodyweight version"],
  ["barbell-row", "dumbbell-row", "Unilateral, supported"],
  ["barbell-row", "chest-supported-row", "Spares the lower back"],
  ["barbell-row", "seated-cable-row", "Cable option"],
  ["seated-cable-row", "chest-supported-row", "Machine option"],
  ["seated-cable-row", "dumbbell-row", "Dumbbell option"],
  ["overhead-press", "seated-dumbbell-press", "Supported, dumbbell"],
  ["lateral-raise", "cable-lateral-raise", "Tension at the bottom"],
  ["face-pull", "reverse-pec-deck", "Machine option"],
  ["face-pull", "band-pull-apart", "Band option"],
  ["back-squat", "hack-squat", "Machine, spares the back"],
  ["back-squat", "leg-press", "No spinal loading"],
  ["back-squat", "goblet-squat", "Light / home option"],
  ["back-squat", "front-squat", "More upright"],
  ["front-squat", "back-squat", "Back-loaded version"],
  ["front-squat", "hack-squat", "Machine option"],
  ["leg-press", "hack-squat", "Machine squat"],
  ["romanian-deadlift", "dumbbell-romanian-deadlift", "Dumbbell version"],
  ["romanian-deadlift", "leg-curl", "Isolation option"],
  ["deadlift", "trap-bar-deadlift", "Easier to learn"],
  ["deadlift", "romanian-deadlift", "Less fatigue"],
  ["leg-curl", "lying-leg-curl", "Lying version"],
  ["lying-leg-curl", "leg-curl", "Seated version"],
  ["bulgarian-split-squat", "walking-lunge", "Lunge option"],
  ["hip-thrust", "romanian-deadlift", "Hinge option"],
  ["triceps-pushdown", "overhead-triceps-extension", "Long-head focus"],
  ["skull-crusher", "overhead-triceps-extension", "Cable option"],
  ["barbell-curl", "hammer-curl", "Neutral grip"],
  ["barbell-curl", "incline-dumbbell-curl", "Stretched position"],
  ["standing-calf-raise", "seated-calf-raise", "Seated version"],
  ["hanging-leg-raise", "cable-crunch", "Loadable option"],
  ["dip", "dumbbell-bench-press", "Shoulder-friendly"],
];
