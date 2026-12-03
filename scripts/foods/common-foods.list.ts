/**
 * The starter list of common whole foods (about 250), curated against USDA FoodData Central.
 *
 * Each entry names one USDA FoodData Central food by its exact SR Legacy description (or a
 * Foundation Foods description with `dataset: "foundation"`). The numbers are NOT typed here:
 * `scripts/foods/build-common-foods.ts` reads them from the USDA download, so every value in the
 * app traces back to the source. What this file adds is the curation USDA does not have:
 *
 * - `name`: plain US words, as a lifter would say it ("Ground beef, 95% lean"), with `aliases` for
 *   the other words people search by ("hamburger", "95/5").
 * - `state`: "raw" or "cooked" where it matters, so the label always says which one it is.
 * - `servings`: the household measures offered beside grams. `usda` picks the USDA portion by a
 *   substring of its "amount modifier" text; `grams` is what we expect it to weigh. The build
 *   uses USDA's weight when it finds the portion and flags any gap over 10 % against `grams`.
 *   A serving with only `grams` is ours (for example "1 scoop" of whey).
 *
 * The build's --suggest mode prints the closest USDA descriptions for anything that does not match.
 * USDA appends "(Includes foods for USDA's Food Distribution Program)" to some names; the build
 * ignores that suffix, so leave it out here.
 */

export type Serving = { label: string; grams: number; usda?: string };
export type CommonFoodSpec = {
  key: string;
  name: string;
  group: Group;
  state: "raw" | "cooked" | null;
  usda: string;
  dataset?: "sr_legacy" | "foundation";
  aliases?: string[];
  servings: Serving[];
};

export type Group =
  | "Eggs"
  | "Dairy"
  | "Beef"
  | "Pork"
  | "Lamb"
  | "Poultry"
  | "Fish and seafood"
  | "Grains and starches"
  | "Beans, lentils and soy"
  | "Fruit"
  | "Vegetables"
  | "Nuts and seeds"
  | "Oils and fats"
  | "Staples";

const s = (label: string, grams: number, usda?: string): Serving => ({ label, grams, usda });
const cup = (grams: number, label = "1 cup") => s(label, grams, "cup");
const tbsp = (grams: number) => s("1 tbsp", grams, "tbsp");
const oz = (n = 1) => s(`${n} oz`, Math.round(28.35 * n * 10) / 10);

/* ------------------------------------------------------------------ */
/* Builders for families that differ only by cut or lean %             */
/* ------------------------------------------------------------------ */

function rawCooked(
  group: Group,
  key: string,
  name: string,
  raw: string,
  cooked: string,
  cookedWord: string,
  extra: { aliases?: string[]; rawDataset?: "foundation"; rawServings?: Serving[]; cookedServings?: Serving[] } = {},
): CommonFoodSpec[] {
  return [
    { key: `${key}-raw`, name: `${name}, raw`, group, state: "raw", usda: raw, dataset: extra.rawDataset, aliases: extra.aliases, servings: extra.rawServings ?? [oz(4)] },
    { key: `${key}-cooked`, name: `${name}, ${cookedWord}`, group, state: "cooked", usda: cooked, aliases: extra.aliases, servings: extra.cookedServings ?? [oz(3)] },
  ];
}

const mince = (lean: number): CommonFoodSpec[] =>
  rawCooked(
    "Beef",
    `ground-beef-${lean}`,
    `Ground beef, ${lean}% lean`,
    `Beef, ground, ${lean}% lean meat / ${100 - lean}% fat, raw`,
    `Beef, ground, ${lean}% lean meat / ${100 - lean}% fat, crumbles, cooked, pan-browned`,
    "cooked",
    { aliases: ["hamburger", `${lean}/${100 - lean}`, "beef mince"], cookedServings: [oz(3), oz(4)] },
  );

/* ------------------------------------------------------------------ */
/* The list                                                            */
/* ------------------------------------------------------------------ */

export const COMMON_FOODS: CommonFoodSpec[] = [
  /* Eggs ------------------------------------------------------------ */
  {
    key: "egg-whole-raw",
    name: "Egg, whole, raw",
    group: "Eggs",
    state: "raw",
    usda: "Egg, whole, raw, fresh",
    aliases: ["eggs"],
    servings: [s("1 large egg", 50, "large"), s("1 medium egg", 44, "medium"), s("1 extra large egg", 56, "extra large"), s("1 small egg", 38, "small"), s("1 jumbo egg", 63, "jumbo")],
  },
  { key: "egg-white-raw", name: "Egg white, raw", group: "Eggs", state: "raw", usda: "Egg, white, raw, fresh", aliases: ["egg whites", "liquid egg white"], servings: [s("1 large egg white", 33, "large"), cup(243)] },
  { key: "egg-yolk-raw", name: "Egg yolk, raw", group: "Eggs", state: "raw", usda: "Egg, yolk, raw, fresh", servings: [s("1 large egg yolk", 17, "large")] },
  { key: "egg-boiled", name: "Egg, hard-boiled", group: "Eggs", state: "cooked", usda: "Egg, whole, cooked, hard-boiled", aliases: ["boiled egg"], servings: [s("1 large egg", 50, "large")] },
  { key: "egg-fried", name: "Egg, fried", group: "Eggs", state: "cooked", usda: "Egg, whole, cooked, fried", servings: [s("1 large egg", 46, "large")] },
  { key: "egg-scrambled", name: "Egg, scrambled", group: "Eggs", state: "cooked", usda: "Egg, whole, cooked, scrambled", aliases: ["scrambled eggs"], servings: [s("1 large egg", 61, "large"), cup(220)] },
  { key: "egg-poached", name: "Egg, poached", group: "Eggs", state: "cooked", usda: "Egg, whole, cooked, poached", servings: [s("1 large egg", 50, "large")] },

  /* Dairy ----------------------------------------------------------- */
  { key: "milk-whole", name: "Whole milk (3.25%)", group: "Dairy", state: null, usda: "Milk, whole, 3.25% milkfat, with added vitamin D", aliases: ["vitamin d milk"], servings: [cup(244)] },
  { key: "milk-2", name: "2% milk (reduced fat)", group: "Dairy", state: null, usda: "Milk, reduced fat, fluid, 2% milkfat, with added vitamin A and vitamin D", aliases: ["reduced fat milk"], servings: [cup(244)] },
  { key: "milk-1", name: "1% milk (low fat)", group: "Dairy", state: null, usda: "Milk, lowfat, fluid, 1% milkfat, with added vitamin A and vitamin D", aliases: ["low fat milk"], servings: [cup(244)] },
  { key: "milk-skim", name: "Skim milk (fat free)", group: "Dairy", state: null, usda: "Milk, nonfat, fluid, with added vitamin A and vitamin D (fat free or skim)", aliases: ["fat free milk", "nonfat milk"], servings: [cup(245)] },
  { key: "milk-chocolate", name: "Chocolate milk, reduced fat", group: "Dairy", state: null, usda: "Milk, chocolate, fluid, commercial, reduced fat, with added vitamin A and vitamin D", servings: [cup(250)] },
  { key: "yogurt-greek-0", name: "Greek yogurt, plain, nonfat", group: "Dairy", state: null, usda: "Yogurt, Greek, plain, nonfat", aliases: ["fat free greek yogurt", "0% greek yogurt"], servings: [s("1 container", 170, "container")] },
  { key: "yogurt-greek-2", name: "Greek yogurt, plain, low fat", group: "Dairy", state: null, usda: "Yogurt, Greek, plain, lowfat", servings: [s("1 container", 200, "container")] },
  { key: "yogurt-greek-whole", name: "Greek yogurt, plain, whole milk", group: "Dairy", state: null, usda: "Yogurt, Greek, plain, whole milk", aliases: ["full fat greek yogurt"], servings: [s("1 container", 170)] },
  { key: "yogurt-plain-lowfat", name: "Yogurt, plain, low fat", group: "Dairy", state: null, usda: "Yogurt, plain, low fat", servings: [cup(245)] },
  { key: "yogurt-plain-whole", name: "Yogurt, plain, whole milk", group: "Dairy", state: null, usda: "Yogurt, plain, whole milk", servings: [cup(245)] },
  { key: "cottage-cheese-2", name: "Cottage cheese, 2% (low fat)", group: "Dairy", state: null, usda: "Cheese, cottage, lowfat, 2% milkfat", servings: [cup(226), s("½ cup", 113)] },
  { key: "cottage-cheese-1", name: "Cottage cheese, 1% (low fat)", group: "Dairy", state: null, usda: "Cheese, cottage, lowfat, 1% milkfat", servings: [cup(226), s("½ cup", 113)] },
  { key: "cottage-cheese-full", name: "Cottage cheese, 4% (whole milk)", group: "Dairy", state: null, usda: "Cheese, cottage, creamed, large or small curd", servings: [cup(210), s("½ cup", 105)] },
  { key: "cheese-cheddar", name: "Cheddar cheese", group: "Dairy", state: null, usda: "Cheese, cheddar", aliases: ["cheese"], servings: [oz(), s("1 slice", 28, "slice"), s("1 cup shredded", 113, "cup, shredded")] },
  { key: "cheese-mozzarella", name: "Mozzarella, whole milk", group: "Dairy", state: null, usda: "Cheese, mozzarella, whole milk", servings: [oz()] },
  { key: "cheese-mozzarella-light", name: "Mozzarella, part skim", group: "Dairy", state: null, usda: "Cheese, mozzarella, part skim milk", aliases: ["light mozzarella"], servings: [oz()] },
  { key: "cheese-parmesan", name: "Parmesan, grated", group: "Dairy", state: null, usda: "Cheese, parmesan, grated", servings: [tbsp(5)] },
  { key: "cheese-feta", name: "Feta cheese", group: "Dairy", state: null, usda: "Cheese, feta", servings: [oz(), cup(150, "1 cup crumbled")] },
  { key: "cheese-swiss", name: "Swiss cheese", group: "Dairy", state: null, usda: "Cheese, swiss", servings: [oz(), s("1 slice", 28, "slice")] },
  { key: "cheese-ricotta", name: "Ricotta, part skim", group: "Dairy", state: null, usda: "Cheese, ricotta, part skim milk", servings: [s("½ cup", 124)] },
  { key: "cheese-cream", name: "Cream cheese", group: "Dairy", state: null, usda: "Cheese, cream", servings: [tbsp(14.5)] },
  { key: "cheese-provolone", name: "Provolone", group: "Dairy", state: null, usda: "Cheese, provolone", servings: [oz(), s("1 slice", 28, "slice")] },
  { key: "butter-salted", name: "Butter, salted", group: "Dairy", state: null, usda: "Butter, salted", servings: [tbsp(14.2), s("1 pat", 5, "pat")] },
  { key: "cream-heavy", name: "Heavy cream", group: "Dairy", state: null, usda: "Cream, fluid, heavy whipping", aliases: ["heavy whipping cream", "whipping cream"], servings: [tbsp(15)] },
  { key: "sour-cream", name: "Sour cream", group: "Dairy", state: null, usda: "Cream, sour, cultured", servings: [tbsp(12)] },
  { key: "kefir", name: "Kefir, low fat, plain", group: "Dairy", state: null, usda: "Kefir, lowfat, plain, LIFEWAY", servings: [cup(243)] },
  { key: "soy-milk", name: "Soy milk, unsweetened", group: "Dairy", state: null, usda: "Soymilk, original and vanilla, unfortified", aliases: ["soymilk"], servings: [cup(243)] },
  { key: "almond-milk", name: "Almond milk, unsweetened", group: "Dairy", state: null, usda: "Beverages, almond milk, unsweetened, shelf stable", servings: [cup(240)] },

  /* Beef ------------------------------------------------------------ */
  ...mince(70),
  ...mince(80),
  ...mince(85),
  ...mince(90),
  ...mince(93),
  ...mince(95),
  ...rawCooked(
    "Beef",
    "beef-sirloin",
    "Top sirloin steak, lean",
    "Beef, top sirloin, steak, separable lean only, trimmed to 1/8\" fat, choice, raw",
    "Beef, top sirloin, steak, separable lean only, trimmed to 1/8\" fat, choice, cooked, broiled",
    "grilled",
    { aliases: ["steak", "sirloin"] },
  ),
  ...rawCooked(
    "Beef",
    "beef-ribeye",
    "Beef ribeye steak",
    "Beef, rib eye steak, boneless, lip off, separable lean and fat, trimmed to 0\" fat, choice, raw",
    "Beef, rib eye steak, boneless, lip off, separable lean and fat, trimmed to 0\" fat, choice, cooked, grilled",
    "grilled",
    { aliases: ["steak", "rib eye", "rib steak"] },
  ),
  ...rawCooked(
    "Beef",
    "beef-tenderloin",
    "Beef tenderloin (filet mignon)",
    "Beef, tenderloin, steak, separable lean only, trimmed to 1/8\" fat, choice, raw",
    "Beef, tenderloin, steak, separable lean only, trimmed to 1/8\" fat, choice, cooked, broiled",
    "grilled",
    { aliases: ["steak", "filet"] },
  ),
  ...rawCooked(
    "Beef",
    "beef-strip",
    "New York strip steak, lean",
    "Beef, short loin, top loin, steak, separable lean only, trimmed to 1/8\" fat, choice, raw",
    "Beef, short loin, top loin, steak, separable lean only, trimmed to 1/8\" fat, choice, cooked, broiled",
    "grilled",
    { aliases: ["steak", "strip steak", "top loin", "kansas city strip"] },
  ),
  ...rawCooked(
    "Beef",
    "beef-flank",
    "Beef flank steak",
    "Beef, flank, steak, separable lean and fat, trimmed to 0\" fat, choice, raw",
    "Beef, flank, steak, separable lean and fat, trimmed to 0\" fat, choice, cooked, broiled",
    "grilled",
    { aliases: ["steak"] },
  ),
  ...rawCooked(
    "Beef",
    "beef-brisket",
    "Beef brisket",
    "Beef, brisket, flat half, separable lean and fat, trimmed to 1/8\" fat, all grades, raw",
    "Beef, brisket, flat half, separable lean and fat, trimmed to 1/8\" fat, all grades, cooked, braised",
    "braised",
  ),
  ...rawCooked(
    "Beef",
    "beef-chuck",
    "Beef chuck roast, lean",
    "Beef, chuck, arm pot roast, separable lean only, trimmed to 1/8\" fat, choice, raw",
    "Beef, chuck, arm pot roast, separable lean only, trimmed to 1/8\" fat, choice, cooked, braised",
    "braised",
    { aliases: ["pot roast", "stew meat"] },
  ),
  ...rawCooked(
    "Beef",
    "beef-eye-round",
    "Eye of round roast, lean",
    "Beef, round, eye of round roast, boneless, separable lean only, trimmed to 0\" fat, select, raw",
    "Beef, round, eye of round roast, boneless, separable lean only, trimmed to 0\" fat, select, cooked, roasted",
    "roasted",
    { aliases: ["roast beef"] },
  ),
  { key: "beef-jerky", name: "Beef jerky", group: "Beef", state: null, usda: "Snacks, beef jerky, chopped and formed", servings: [oz()] },

  /* Pork ------------------------------------------------------------ */
  ...rawCooked(
    "Pork",
    "pork-loin-chop",
    "Pork loin chop, lean",
    "Pork, fresh, loin, center loin (chops), bone-in, separable lean only, raw",
    "Pork, fresh, loin, center loin (chops), bone-in, separable lean only, cooked, broiled",
    "grilled",
    { aliases: ["pork chop"] },
  ),
  ...rawCooked(
    "Pork",
    "pork-tenderloin",
    "Pork tenderloin",
    "Pork, fresh, loin, tenderloin, separable lean only, raw",
    "Pork, fresh, loin, tenderloin, separable lean only, cooked, roasted",
    "roasted",
    {},
  ),
  ...rawCooked("Pork", "ground-pork", "Ground pork", "Pork, fresh, ground, raw", "Pork, fresh, ground, cooked", "cooked", { aliases: ["pork mince"] }),
  ...rawCooked(
    "Pork",
    "pork-shoulder",
    "Pork shoulder",
    "Pork, fresh, shoulder, whole, separable lean and fat, raw",
    "Pork, fresh, shoulder, whole, separable lean and fat, cooked, roasted",
    "roasted",
    { aliases: ["pulled pork", "pork butt"] },
  ),
  { key: "bacon-cooked", name: "Bacon, pan-fried", group: "Pork", state: "cooked", usda: "Pork, cured, bacon, pre-sliced, cooked, pan-fried", aliases: ["bacon strips"], servings: [s("1 slice", 11.5, "slice")] },
  { key: "bacon-back", name: "Canadian bacon", group: "Pork", state: "cooked", usda: "Canadian bacon, cooked, pan-fried", aliases: ["back bacon"], servings: [s("1 slice", 14, "slice")] },
  { key: "ham-sliced", name: "Ham, sliced", group: "Pork", state: "cooked", usda: "Ham, sliced, regular (approximately 11% fat)", aliases: ["deli ham"], servings: [s("1 slice", 28, "slice")] },
  { key: "pork-sausage", name: "Pork sausage, link or patty, cooked", group: "Pork", state: "cooked", usda: "Pork sausage, link/patty, cooked, pan-fried", aliases: ["breakfast sausage"], servings: [s("1 link", 23, "link"), s("1 patty", 27, "patty")] },

  /* Lamb ------------------------------------------------------------ */
  ...rawCooked("Lamb", "ground-lamb", "Ground lamb", "Lamb, ground, raw", "Lamb, ground, cooked, broiled", "cooked", { aliases: ["lamb mince"] }),
  ...rawCooked(
    "Lamb",
    "lamb-leg",
    "Leg of lamb, lean",
    "Lamb, leg, whole (shank and sirloin), separable lean only, trimmed to 1/4\" fat, choice, raw",
    "Lamb, leg, whole (shank and sirloin), separable lean only, trimmed to 1/4\" fat, choice, cooked, roasted",
    "roasted",
    { aliases: ["roast lamb"] },
  ),
  ...rawCooked(
    "Lamb",
    "lamb-loin-chop",
    "Lamb loin chop",
    "Lamb, loin, separable lean and fat, trimmed to 1/4\" fat, choice, raw",
    "Lamb, loin, separable lean and fat, trimmed to 1/4\" fat, choice, cooked, broiled",
    "grilled",
    { aliases: ["lamb chop"] },
  ),

  /* Poultry --------------------------------------------------------- */
  ...rawCooked(
    "Poultry",
    "chicken-breast",
    "Chicken breast, boneless, skinless",
    "Chicken, breast, boneless, skinless, raw",
    "Chicken, broilers or fryers, breast, meat only, cooked, roasted",
    "roasted",
    { aliases: ["chicken", "skinless chicken breast"], rawDataset: "foundation", rawServings: [oz(4), s("1 breast", 174)], cookedServings: [oz(3), s("1 breast", 140), cup(140, "1 cup diced")] },
  ),
  ...rawCooked(
    "Poultry",
    "chicken-breast-skin",
    "Chicken breast, with skin",
    "Chicken, broilers or fryers, breast, meat and skin, raw",
    "Chicken, broilers or fryers, breast, meat and skin, cooked, roasted",
    "roasted",
    { aliases: ["chicken"] },
  ),
  ...rawCooked(
    "Poultry",
    "chicken-thigh",
    "Chicken thigh, boneless, skinless",
    "Chicken, thigh, boneless, skinless, raw",
    "Chicken, broilers or fryers, thigh, meat only, cooked, roasted",
    "roasted",
    { aliases: ["chicken"], rawDataset: "foundation", rawServings: [oz(4), s("1 thigh", 113)], cookedServings: [oz(3), s("1 thigh", 85)] },
  ),
  ...rawCooked(
    "Poultry",
    "chicken-thigh-skin",
    "Chicken thigh, with skin",
    "Chicken, broilers or fryers, thigh, meat and skin, raw",
    "Chicken, broilers or fryers, thigh, meat and skin, cooked, roasted",
    "roasted",
    { aliases: ["chicken"] },
  ),
  { key: "chicken-drumstick", name: "Chicken drumstick, with skin, roasted", group: "Poultry", state: "cooked", usda: "Chicken, broilers or fryers, drumstick, meat and skin, cooked, roasted", aliases: ["chicken leg"], servings: [oz(3)] },
  { key: "chicken-wing", name: "Chicken wing, with skin, roasted", group: "Poultry", state: "cooked", usda: "Chicken, broilers or fryers, wing, meat and skin, cooked, roasted", aliases: ["wings"], servings: [oz(3)] },
  ...rawCooked("Poultry", "ground-chicken", "Ground chicken", "Chicken, ground, raw", "Chicken, ground, crumbles, cooked, pan-browned", "cooked", { aliases: ["chicken mince"] }),
  ...rawCooked(
    "Poultry",
    "turkey-breast",
    "Turkey breast, skinless",
    "Turkey, whole, breast, meat only, raw",
    "Turkey, whole, breast, meat only, cooked, roasted",
    "roasted",
    { aliases: ["turkey"] },
  ),
  ...rawCooked("Poultry", "ground-turkey-93", "Ground turkey, 93% lean", "Turkey, ground, 93% lean, 7% fat, raw", "Turkey, ground, 93% lean, 7% fat, pan-broiled crumbles", "cooked", {
    aliases: ["93/7", "turkey mince"],
  }),
  ...rawCooked("Poultry", "ground-turkey-85", "Ground turkey, 85% lean", "Turkey, ground, 85% lean, 15% fat, raw", "Turkey, ground, 85% lean, 15% fat, pan-broiled crumbles", "cooked", {
    aliases: ["85/15", "turkey mince"],
  }),
  { key: "turkey-deli", name: "Deli turkey breast, sliced", group: "Poultry", state: "cooked", usda: "Turkey breast, sliced, prepackaged", aliases: ["lunch meat", "turkey slices"], servings: [s("1 slice", 16, "slice"), oz(2)] },
  { key: "chicken-roast-whole", name: "Roasted chicken, meat and skin", group: "Poultry", state: "cooked", usda: "Chicken, broilers or fryers, meat and skin, cooked, roasted", aliases: ["rotisserie chicken"], servings: [oz(3), cup(140, "1 cup chopped")] },

  /* Fish and seafood ------------------------------------------------ */
  ...rawCooked("Fish and seafood", "salmon-farmed", "Salmon, Atlantic, farmed", "Fish, salmon, Atlantic, farmed, raw", "Fish, salmon, Atlantic, farmed, cooked, dry heat", "cooked", {
    aliases: ["salmon fillet"],
    rawServings: [oz(4), oz(6)],
    cookedServings: [oz(3), oz(5)],
  }),
  ...rawCooked("Fish and seafood", "salmon-wild", "Salmon, Atlantic, wild", "Fish, salmon, Atlantic, wild, raw", "Fish, salmon, Atlantic, wild, cooked, dry heat", "cooked", { aliases: ["salmon fillet"] }),
  { key: "salmon-smoked", name: "Smoked salmon", group: "Fish and seafood", state: null, usda: "Fish, salmon, chinook, smoked", aliases: ["lox"], servings: [oz()] },
  { key: "tuna-canned-water", name: "Tuna, canned in water, drained", group: "Fish and seafood", state: null, usda: "Fish, tuna, light, canned in water, drained solids", aliases: ["canned tuna", "tuna can"], servings: [s("1 can, drained", 165, "can"), oz(3)] },
  { key: "tuna-canned-oil", name: "Tuna, canned in oil, drained", group: "Fish and seafood", state: null, usda: "Fish, tuna, light, canned in oil, drained solids", aliases: ["canned tuna"], servings: [s("1 can, drained", 171, "can"), oz(3)] },
  ...rawCooked("Fish and seafood", "tuna-steak", "Yellowfin tuna steak", "Fish, tuna, fresh, yellowfin, raw", "Fish, tuna, yellowfin, fresh, cooked, dry heat", "cooked", { aliases: ["ahi"] }),
  ...rawCooked("Fish and seafood", "cod", "Cod, Atlantic", "Fish, cod, Atlantic, raw", "Fish, cod, Atlantic, cooked, dry heat", "cooked", { aliases: ["white fish"] }),
  ...rawCooked("Fish and seafood", "tilapia", "Tilapia", "Fish, tilapia, raw", "Fish, tilapia, cooked, dry heat", "cooked", { aliases: ["white fish"] }),
  ...rawCooked("Fish and seafood", "haddock", "Haddock", "Fish, haddock, raw", "Fish, haddock, cooked, dry heat", "cooked", { aliases: ["white fish"] }),
  ...rawCooked("Fish and seafood", "pollock", "Pollock, Alaska", "Fish, pollock, Alaska, raw", "Fish, pollock, Alaska, cooked", "cooked", { aliases: ["white fish"] }),
  ...rawCooked("Fish and seafood", "trout", "Trout, rainbow, farmed", "Fish, trout, rainbow, farmed, raw", "Fish, trout, rainbow, farmed, cooked, dry heat", "cooked"),
  ...rawCooked("Fish and seafood", "halibut", "Halibut", "Fish, halibut, Atlantic and Pacific, raw", "Fish, halibut, Atlantic and Pacific, cooked, dry heat", "cooked"),
  ...rawCooked("Fish and seafood", "mackerel", "Mackerel, Atlantic", "Fish, mackerel, Atlantic, raw", "Fish, mackerel, Atlantic, cooked, dry heat", "cooked"),
  { key: "sardines", name: "Sardines, canned in oil, drained", group: "Fish and seafood", state: null, usda: "Fish, sardine, Atlantic, canned in oil, drained solids with bone", aliases: ["canned sardines"], servings: [s("1 can", 92, "can"), s("1 sardine", 12, "small")] },
  ...rawCooked("Fish and seafood", "shrimp", "Shrimp", "Crustaceans, shrimp, raw", "Crustaceans, shrimp, cooked", "cooked", { aliases: ["prawns", "jumbo shrimp"] }),
  ...rawCooked("Fish and seafood", "scallops", "Scallops", "Mollusks, scallop, mixed species, raw", "Mollusks, scallop, mixed species, cooked, breaded and fried", "fried, breaded"),
  { key: "crab", name: "Crab, cooked", group: "Fish and seafood", state: "cooked", usda: "Crustaceans, crab, blue, cooked, moist heat", servings: [oz(3)] },
  { key: "mussels", name: "Mussels, cooked", group: "Fish and seafood", state: "cooked", usda: "Mollusks, mussel, blue, cooked, moist heat", servings: [oz(3)] },

  /* Grains and starches -------------------------------------------- */
  { key: "oats", name: "Rolled oats, dry", group: "Grains and starches", state: "raw", usda: "Cereals, oats, regular and quick, not fortified, dry", aliases: ["oatmeal", "old fashioned oats", "quick oats"], servings: [cup(81), s("½ cup", 40.5)] },
  { key: "oatmeal-cooked", name: "Oatmeal, cooked with water", group: "Grains and starches", state: "cooked", usda: "Cereals, oats, regular and quick, unenriched, cooked with water (includes boiling and microwaving), without salt", aliases: ["porridge"], servings: [cup(234)] },
  ...rawCooked("Grains and starches", "rice-white", "White rice, long grain", "Rice, white, long-grain, regular, raw, unenriched", "Rice, white, long-grain, regular, unenriched, cooked without salt", "cooked", {
    aliases: ["rice", "jasmine rice", "basmati rice"],
    rawServings: [cup(185), s("¼ cup", 46)],
    cookedServings: [cup(158)],
  }),
  ...rawCooked("Grains and starches", "rice-brown", "Brown rice, long grain", "Rice, brown, long-grain, raw", "Rice, brown, long-grain, cooked", "cooked", { aliases: ["rice"], rawServings: [cup(185)], cookedServings: [cup(202)] }),
  ...rawCooked("Grains and starches", "pasta", "Pasta, dry", "Pasta, dry, unenriched", "Pasta, cooked, unenriched, without added salt", "cooked", {
    aliases: ["spaghetti", "penne", "macaroni"],
    rawServings: [oz(2)],
    cookedServings: [s("1 cup spaghetti", 124, "cup spaghetti not packed"), s("1 cup penne", 107, "cup penne")],
  }),
  ...rawCooked("Grains and starches", "pasta-whole-wheat", "Whole wheat pasta, dry", "Pasta, whole-wheat, dry", "Pasta, whole-wheat, cooked", "cooked", { aliases: ["whole wheat spaghetti"], rawServings: [oz(2)], cookedServings: [s("1 cup spaghetti", 117, "cup spaghetti not packed"), s("1 cup penne", 97, "cup penne")] }),
  ...rawCooked("Grains and starches", "quinoa", "Quinoa", "Quinoa, uncooked", "Quinoa, cooked", "cooked", { rawServings: [cup(170)], cookedServings: [cup(185)] }),
  { key: "couscous-cooked", name: "Couscous, cooked", group: "Grains and starches", state: "cooked", usda: "Couscous, cooked", servings: [s("1 cup", 157, "cup, cooked")] },
  { key: "bulgur-cooked", name: "Bulgur, cooked", group: "Grains and starches", state: "cooked", usda: "Bulgur, cooked", servings: [cup(182)] },
  { key: "barley-cooked", name: "Pearl barley, cooked", group: "Grains and starches", state: "cooked", usda: "Barley, pearled, cooked", servings: [cup(157)] },
  { key: "buckwheat-cooked", name: "Buckwheat groats, cooked", group: "Grains and starches", state: "cooked", usda: "Buckwheat groats, roasted, cooked", servings: [cup(168)] },
  { key: "bread-white", name: "White bread", group: "Grains and starches", state: null, usda: "Bread, white, commercially prepared (includes soft bread crumbs)", aliases: ["toast"], servings: [s("1 slice", 29, "slice")] },
  { key: "bread-wholemeal", name: "Whole wheat bread", group: "Grains and starches", state: null, usda: "Bread, whole-wheat, commercially prepared", aliases: ["wheat bread", "toast"], servings: [s("1 slice", 32, "slice")] },
  { key: "bread-sourdough", name: "Sourdough or French bread", group: "Grains and starches", state: null, usda: "Bread, french or vienna (includes sourdough)", aliases: ["sourdough", "baguette"], servings: [s("1 slice", 32), oz(2)] },
  { key: "bread-rye", name: "Rye bread", group: "Grains and starches", state: null, usda: "Bread, rye", servings: [s("1 slice", 32, "slice, regular")] },
  { key: "bagel", name: "Bagel, plain", group: "Grains and starches", state: null, usda: "Bagels, plain, enriched, with calcium propionate (includes onion, poppy, sesame)", servings: [s("1 medium bagel", 105, "medium")] },
  { key: "tortilla-flour", name: "Flour tortilla", group: "Grains and starches", state: null, usda: "Tortillas, ready-to-bake or -fry, flour, refrigerated", aliases: ["wrap", "tortilla"], servings: [s("1 tortilla (10 in)", 72)] },
  { key: "tortilla-corn", name: "Corn tortilla", group: "Grains and starches", state: null, usda: "Tortillas, ready-to-bake or -fry, corn", servings: [s("1 tortilla", 26, "tortilla")] },
  { key: "english-muffin", name: "English muffin", group: "Grains and starches", state: null, usda: "Muffins, English, plain, enriched, with ca prop (includes sourdough)", servings: [s("1 muffin", 57, "muffin")] },
  { key: "rice-cakes", name: "Rice cakes, plain", group: "Grains and starches", state: null, usda: "Snacks, rice cakes, brown rice, plain, unsalted", servings: [s("1 cake", 9, "cake")] },
  { key: "cornflakes", name: "Corn flakes cereal", group: "Grains and starches", state: null, usda: "Cereals ready-to-eat, RALSTON Corn Flakes", servings: [cup(28)] },
  { key: "granola", name: "Granola", group: "Grains and starches", state: null, usda: "Cereals ready-to-eat, granola, homemade", aliases: ["cereal"], servings: [s("½ cup", 61)] },
  { key: "cream-of-rice", name: "Cream of rice, cooked", group: "Grains and starches", state: "cooked", usda: "Cereals, CREAM OF RICE, cooked with water, with salt", servings: [cup(244)] },
  ...rawCooked("Grains and starches", "potato", "White potato", "Potatoes, white, flesh and skin, raw", "Potatoes, baked, flesh and skin, without salt", "baked", {
    aliases: ["potatoes", "russet potato", "baked potato"],
    rawServings: [s("1 medium potato", 213, "medium")],
    cookedServings: [s("1 medium potato", 173, "medium")],
  }),
  { key: "potato-boiled", name: "Potato, boiled, no skin", group: "Grains and starches", state: "cooked", usda: "Potatoes, boiled, cooked without skin, flesh, without salt", aliases: ["potatoes"], servings: [s("1 medium potato", 167, "medium"), s("½ cup diced", 78, "0.5 cup")] },
  ...rawCooked("Grains and starches", "sweet-potato", "Sweet potato", "Sweet potato, raw, unprepared", "Sweet potato, cooked, baked in skin, flesh, without salt", "baked", {
    rawServings: [s("1 medium (5 in long)", 130, "sweetpotato")],
    cookedServings: [s("1 medium", 114, "medium")],
  }),
  { key: "fries", name: "French fries, oven-baked", group: "Grains and starches", state: "cooked", usda: "Potatoes, french fried, all types, salt not added in processing, frozen, oven-heated", aliases: ["fries", "frozen fries"], servings: [s("10 fries", 50)] },

  /* Beans, lentils and soy ----------------------------------------- */
  { key: "black-beans", name: "Black beans, cooked", group: "Beans, lentils and soy", state: "cooked", usda: "Beans, black, mature seeds, cooked, boiled, without salt", servings: [cup(172)] },
  { key: "kidney-beans", name: "Kidney beans, cooked", group: "Beans, lentils and soy", state: "cooked", usda: "Beans, kidney, all types, mature seeds, cooked, boiled, without salt", servings: [cup(177)] },
  { key: "pinto-beans", name: "Pinto beans, cooked", group: "Beans, lentils and soy", state: "cooked", usda: "Beans, pinto, mature seeds, cooked, boiled, without salt", servings: [cup(171)] },
  { key: "chickpeas", name: "Chickpeas, cooked", group: "Beans, lentils and soy", state: "cooked", usda: "Chickpeas (garbanzo beans, bengal gram), mature seeds, cooked, boiled, without salt", aliases: ["garbanzo"], servings: [cup(164)] },
  { key: "lentils", name: "Lentils, cooked", group: "Beans, lentils and soy", state: "cooked", usda: "Lentils, mature seeds, cooked, boiled, without salt", servings: [cup(198)] },
  { key: "baked-beans", name: "Baked beans, canned", group: "Beans, lentils and soy", state: null, usda: "Beans, baked, canned, plain or vegetarian", servings: [cup(254), s("½ cup", 127)] },
  { key: "edamame", name: "Edamame, cooked", group: "Beans, lentils and soy", state: "cooked", usda: "Edamame, frozen, prepared", aliases: ["soy beans"], servings: [cup(155)] },
  { key: "tofu-firm", name: "Tofu, firm", group: "Beans, lentils and soy", state: null, usda: "Tofu, firm, prepared with calcium sulfate and magnesium chloride (nigari)", servings: [s("½ cup", 126)] },
  { key: "tempeh", name: "Tempeh", group: "Beans, lentils and soy", state: null, usda: "Tempeh", servings: [cup(166)] },
  { key: "hummus", name: "Hummus", group: "Beans, lentils and soy", state: null, usda: "Hummus, commercial", servings: [tbsp(15)] },
  { key: "peas", name: "Green peas, cooked", group: "Beans, lentils and soy", state: "cooked", usda: "Peas, green, frozen, cooked, boiled, drained, without salt", servings: [s("½ cup", 80, "0.5 cup")] },
  { key: "peanut-butter", name: "Peanut butter, smooth", group: "Beans, lentils and soy", state: null, usda: "Peanut butter, smooth style, without salt", aliases: ["pb"], servings: [s("2 tbsp", 32, "2 tbsp"), s("1 tbsp", 16)] },

  /* Fruit ---------------------------------------------------------- */
  { key: "banana", name: "Banana", group: "Fruit", state: null, usda: "Bananas, raw", servings: [s("1 medium banana", 118, "medium"), s("1 large banana", 136, "large"), s("1 small banana", 101, "small")] },
  { key: "apple", name: "Apple", group: "Fruit", state: null, usda: "Apples, raw, with skin", servings: [s("1 medium apple", 182, "medium"), s("1 large apple", 223, "large")] },
  { key: "orange", name: "Orange", group: "Fruit", state: null, usda: "Oranges, raw, all commercial varieties", servings: [s("1 medium orange", 131, "fruit")] },
  { key: "blueberries", name: "Blueberries", group: "Fruit", state: null, usda: "Blueberries, raw", servings: [cup(148)] },
  { key: "strawberries", name: "Strawberries", group: "Fruit", state: null, usda: "Strawberries, raw", servings: [s("1 cup whole", 144, "cup, whole"), s("1 medium strawberry", 12, "medium")] },
  { key: "raspberries", name: "Raspberries", group: "Fruit", state: null, usda: "Raspberries, raw", servings: [cup(123)] },
  { key: "blueberries-frozen", name: "Blueberries, frozen", group: "Fruit", state: null, usda: "Blueberries, frozen, unsweetened", aliases: ["frozen berries"], servings: [cup(155)] },
  { key: "grapes", name: "Grapes", group: "Fruit", state: null, usda: "Grapes, red or green (European type, such as Thompson seedless), raw", servings: [cup(151)] },
  { key: "pineapple", name: "Pineapple", group: "Fruit", state: null, usda: "Pineapple, raw, all varieties", servings: [cup(165, "1 cup chunks")] },
  { key: "mango", name: "Mango", group: "Fruit", state: null, usda: "Mangos, raw", servings: [cup(165, "1 cup pieces"), s("1 mango", 336, "fruit")] },
  { key: "watermelon", name: "Watermelon", group: "Fruit", state: null, usda: "Watermelon, raw", servings: [cup(152, "1 cup diced")] },
  { key: "pear", name: "Pear", group: "Fruit", state: null, usda: "Pears, raw", servings: [s("1 medium pear", 178, "medium")] },
  { key: "peach", name: "Peach", group: "Fruit", state: null, usda: "Peaches, yellow, raw", servings: [s("1 medium peach", 150, "medium")] },
  { key: "kiwi", name: "Kiwi", group: "Fruit", state: null, usda: "Kiwifruit, green, raw", servings: [s("1 kiwi", 69, "fruit")] },
  { key: "avocado", name: "Avocado", group: "Fruit", state: null, usda: "Avocados, raw, all commercial varieties", servings: [s("½ avocado", 100), s("1 avocado", 201, "avocado")] },
  { key: "dates", name: "Dates, Medjool", group: "Fruit", state: null, usda: "Dates, medjool", servings: [s("1 date", 24, "date")] },
  { key: "raisins", name: "Raisins", group: "Fruit", state: null, usda: "Raisins, dark, seedless", servings: [s("1 small box", 43, "small box"), oz()] },
  { key: "cherries", name: "Cherries", group: "Fruit", state: null, usda: "Cherries, sweet, raw", servings: [cup(154, "1 cup with pits")] },
  { key: "grapefruit", name: "Grapefruit", group: "Fruit", state: null, usda: "Grapefruit, raw, pink and red, all areas", servings: [s("½ grapefruit", 123, "0.5 fruit")] },
  { key: "plum", name: "Plum", group: "Fruit", state: null, usda: "Plums, raw", servings: [s("1 plum", 66, "fruit")] },
  { key: "orange-juice", name: "Orange juice", group: "Fruit", state: null, usda: "Orange juice, raw", servings: [cup(248)] },

  /* Vegetables ----------------------------------------------------- */
  ...rawCooked("Vegetables", "broccoli", "Broccoli", "Broccoli, raw", "Broccoli, cooked, boiled, drained, without salt", "boiled", { rawServings: [cup(91, "1 cup chopped")], cookedServings: [s("½ cup chopped", 78, "0.5 cup, chopped")] }),
  ...rawCooked("Vegetables", "spinach", "Spinach", "Spinach, raw", "Spinach, cooked, boiled, drained, without salt", "cooked", { rawServings: [cup(30)], cookedServings: [cup(180)] }),
  { key: "kale", name: "Kale", group: "Vegetables", state: "raw", usda: "Kale, raw", servings: [cup(21, "1 cup chopped")] },
  { key: "carrot", name: "Carrot", group: "Vegetables", state: "raw", usda: "Carrots, raw", aliases: ["carrots"], servings: [s("1 medium carrot", 61, "medium"), s("1 cup chopped", 128, "cup chopped")] },
  { key: "tomato", name: "Tomato", group: "Vegetables", state: "raw", usda: "Tomatoes, red, ripe, raw, year round average", aliases: ["tomatoes"], servings: [s("1 medium tomato", 123, "medium"), s("1 cherry tomato", 17, "cherry")] },
  { key: "cucumber", name: "Cucumber", group: "Vegetables", state: "raw", usda: "Cucumber, with peel, raw", servings: [s("½ cup sliced", 52, "0.5 cup slices"), s("1 cucumber", 301, "cucumber")] },
  { key: "pepper-red", name: "Red bell pepper", group: "Vegetables", state: "raw", usda: "Peppers, sweet, red, raw", aliases: ["sweet pepper"], servings: [s("1 medium pepper", 119, "medium")] },
  { key: "pepper-green", name: "Green bell pepper", group: "Vegetables", state: "raw", usda: "Peppers, sweet, green, raw", aliases: ["sweet pepper"], servings: [s("1 medium pepper", 119, "medium")] },
  { key: "onion", name: "Onion", group: "Vegetables", state: "raw", usda: "Onions, raw", servings: [s("1 medium onion", 110, "medium"), cup(160, "1 cup chopped")] },
  { key: "lettuce-romaine", name: "Romaine lettuce", group: "Vegetables", state: "raw", usda: "Lettuce, cos or romaine, raw", aliases: ["salad"], servings: [cup(47, "1 cup shredded")] },
  { key: "lettuce-iceberg", name: "Iceberg lettuce", group: "Vegetables", state: "raw", usda: "Lettuce, iceberg (includes crisphead types), raw", aliases: ["salad"], servings: [s("1 cup shredded", 72, "cup shredded")] },
  { key: "cauliflower", name: "Cauliflower", group: "Vegetables", state: "raw", usda: "Cauliflower, raw", servings: [cup(107, "1 cup chopped")] },
  { key: "green-beans", name: "Green beans, cooked", group: "Vegetables", state: "cooked", usda: "Beans, snap, green, cooked, boiled, drained, without salt", aliases: ["string beans", "snap beans"], servings: [cup(125)] },
  { key: "asparagus", name: "Asparagus, cooked", group: "Vegetables", state: "cooked", usda: "Asparagus, cooked, boiled, drained", servings: [s("4 spears", 60, "4 spears"), s("½ cup", 90, "0.5 cup")] },
  { key: "zucchini", name: "Zucchini", group: "Vegetables", state: "raw", usda: "Squash, summer, zucchini, includes skin, raw", aliases: ["summer squash"], servings: [s("1 medium", 196, "medium")] },
  { key: "mushrooms", name: "Mushrooms, white", group: "Vegetables", state: "raw", usda: "Mushrooms, white, raw", servings: [cup(70, "1 cup sliced")] },
  { key: "corn", name: "Corn kernels, cooked", group: "Vegetables", state: "cooked", usda: "Corn, sweet, yellow, frozen, kernels cut off cob, boiled, drained, without salt", aliases: ["sweet corn"], servings: [cup(165)] },
  { key: "cabbage", name: "Cabbage", group: "Vegetables", state: "raw", usda: "Cabbage, raw", servings: [cup(89, "1 cup chopped")] },
  { key: "brussels-sprouts", name: "Brussels sprouts, cooked", group: "Vegetables", state: "cooked", usda: "Brussels sprouts, cooked, boiled, drained, without salt", servings: [s("½ cup", 78, "0.5 cup"), s("1 sprout", 21, "sprout")] },
  { key: "celery", name: "Celery", group: "Vegetables", state: "raw", usda: "Celery, raw", servings: [s("1 stalk", 40, "stalk")] },
  { key: "garlic", name: "Garlic", group: "Vegetables", state: "raw", usda: "Garlic, raw", servings: [s("1 clove", 3, "clove")] },
  { key: "mixed-veg-frozen", name: "Mixed vegetables, frozen, cooked", group: "Vegetables", state: "cooked", usda: "Vegetables, mixed, frozen, cooked, boiled, drained, without salt", servings: [s("½ cup", 91, "0.5 cup")] },
  { key: "beets", name: "Beets, cooked", group: "Vegetables", state: "cooked", usda: "Beets, cooked, boiled, drained", aliases: ["beetroot"], servings: [s("2 beets", 100, "2 beets")] },

  /* Nuts and seeds ------------------------------------------------- */
  { key: "almonds", name: "Almonds", group: "Nuts and seeds", state: null, usda: "Nuts, almonds", servings: [oz(), s("23 almonds", 28.35)] },
  { key: "peanuts", name: "Peanuts, dry roasted", group: "Nuts and seeds", state: null, usda: "Peanuts, all types, dry-roasted, without salt", servings: [oz()] },
  { key: "cashews", name: "Cashews, dry roasted", group: "Nuts and seeds", state: null, usda: "Nuts, cashew nuts, dry roasted, without salt added", servings: [oz()] },
  { key: "walnuts", name: "Walnuts", group: "Nuts and seeds", state: null, usda: "Nuts, walnuts, english", servings: [oz(), s("14 halves", 28.35)] },
  { key: "pistachios", name: "Pistachios, dry roasted", group: "Nuts and seeds", state: null, usda: "Nuts, pistachio nuts, dry roasted, without salt added", servings: [oz()] },
  { key: "pecans", name: "Pecans", group: "Nuts and seeds", state: null, usda: "Nuts, pecans", servings: [oz()] },
  { key: "macadamia", name: "Macadamia nuts", group: "Nuts and seeds", state: null, usda: "Nuts, macadamia nuts, raw", servings: [oz()] },
  { key: "brazil-nuts", name: "Brazil nuts", group: "Nuts and seeds", state: null, usda: "Nuts, brazilnuts, dried, unblanched", servings: [oz()] },
  { key: "chia", name: "Chia seeds", group: "Nuts and seeds", state: null, usda: "Seeds, chia seeds, dried", servings: [s("1 tbsp", 12), oz()] },
  { key: "flax", name: "Flaxseed", group: "Nuts and seeds", state: null, usda: "Seeds, flaxseed", aliases: ["ground flax"], servings: [tbsp(7)] },
  { key: "pumpkin-seeds", name: "Pumpkin seeds", group: "Nuts and seeds", state: null, usda: "Seeds, pumpkin and squash seed kernels, dried", aliases: ["pepitas"], servings: [oz()] },
  { key: "sunflower-seeds", name: "Sunflower seeds", group: "Nuts and seeds", state: null, usda: "Seeds, sunflower seed kernels, dried", servings: [oz()] },
  { key: "almond-butter", name: "Almond butter", group: "Nuts and seeds", state: null, usda: "Nuts, almond butter, plain, without salt added", servings: [tbsp(16)] },

  /* Oils and fats -------------------------------------------------- */
  { key: "olive-oil", name: "Olive oil", group: "Oils and fats", state: null, usda: "Oil, olive, salad or cooking", servings: [s("1 tbsp", 13.5, "tablespoon"), s("1 tsp", 4.5, "tsp")] },
  { key: "canola-oil", name: "Canola oil", group: "Oils and fats", state: null, usda: "Oil, canola", aliases: ["vegetable oil"], servings: [tbsp(14), s("1 tsp", 4.7, "tsp")] },
  { key: "coconut-oil", name: "Coconut oil", group: "Oils and fats", state: null, usda: "Oil, coconut", servings: [tbsp(13.6)] },
  { key: "avocado-oil", name: "Avocado oil", group: "Oils and fats", state: null, usda: "Oil, avocado", servings: [tbsp(14)] },
  { key: "ghee", name: "Ghee", group: "Oils and fats", state: null, usda: "Butter oil, anhydrous", servings: [tbsp(12.8)] },
  { key: "mayonnaise", name: "Mayonnaise", group: "Oils and fats", state: null, usda: "Salad dressing, mayonnaise, regular", servings: [tbsp(13.8)] },

  /* Staples -------------------------------------------------------- */
  { key: "whey", name: "Whey protein powder", group: "Staples", state: null, usda: "Beverages, Protein powder whey based", aliases: ["protein powder", "protein shake", "whey concentrate"], servings: [s("1 scoop", 30, "scoop")] },
  { key: "honey", name: "Honey", group: "Staples", state: null, usda: "Honey", servings: [tbsp(21)] },
  { key: "maple-syrup", name: "Maple syrup", group: "Staples", state: null, usda: "Syrups, maple", servings: [tbsp(20)] },
  { key: "sugar", name: "Sugar", group: "Staples", state: null, usda: "Sugars, granulated", servings: [s("1 tsp", 4.2, "tsp"), s("1 tbsp", 12.5)] },
  { key: "jam", name: "Jam", group: "Staples", state: null, usda: "Jams and preserves", servings: [tbsp(20)] },
  { key: "dark-chocolate", name: "Dark chocolate, 70-85% cacao", group: "Staples", state: null, usda: "Chocolate, dark, 70-85% cacao solids", servings: [oz(), s("1 square", 10)] },
  { key: "cocoa", name: "Cocoa powder, unsweetened", group: "Staples", state: null, usda: "Cocoa, dry powder, unsweetened", servings: [tbsp(5.4)] },
];
