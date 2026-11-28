// ─────────────────────────────────────────────────────────────
//  Edit this file for your links, departments, market items and rules.
//  Anything marked https://example.com is a placeholder.
// ─────────────────────────────────────────────────────────────
const PH = 'https://example.com';

module.exports = {
  links: [
    { title: 'Start Your Career', emoji: 'career', items: [
      { label: 'Discord Staff Application', url: PH },
      { label: 'In-game Staff Application', url: PH },
      { label: 'Media Team Application', url: PH },
    ] },
    { title: 'In-game Resources', emoji: 'resources', items: [
      { label: 'View Your Moderations', url: PH },
      { label: 'In-game Ban Appeal', url: PH },
      { label: 'Staff Complaint Form', url: PH },
      { label: 'Roleplay Scenario Guide', url: PH },
    ] },
    { title: 'Misc Resources', emoji: 'misc', items: [
      { label: 'Community Center', url: PH },
      { label: 'Whitelisted Group', url: PH },
      { label: 'Main Group', url: PH },
    ] },
  ],

  departments: [
    { name: 'Law Enforcement', desc: 'Patrol, traffic and investigations.', url: PH },
    { name: 'Fire & EMS', desc: 'Fire suppression and emergency medical response.', url: PH },
    { name: 'Department of Transportation', desc: 'Roadwork, towing and traffic control.', url: PH },
    { name: 'Dispatch', desc: 'Radio dispatch and call handling.', url: PH },
  ],

  market: {
    intro: "Hey there! Prior to purchasing any products, please note we do not offer refunds nor do we advertise servers that violate Discord Terms of Service. You can **redeem** your item by clicking 'claim purchase.'",
    disclaimer: 'DISCLAIMER: We do not accept any payments other than robux.',
    // Shown (only to the person who clicks) when someone presses "Marketplace TOS". Edit freely.
    tos: `**Marketplace Terms of Service**

**(1) Payments**
- We only accept Robux. No other payment method is accepted.

**(2) Refunds**
- All purchases are final. We do not offer refunds.

**(3) Claiming**
- Link your Roblox account first, then press **Claim Purchase**. We verify your purchase against your Roblox inventory, so keep it public while claiming.
- Each purchase can only be claimed once and cannot be transferred.

**(4) Advertisements**
- We do not advertise servers that violate Discord Terms of Service, or content that breaks our guidelines.
- Ads are posted in the order they are queued. Staff may decline an ad that breaks the rules.

**(5) Abuse**
- Chargebacks, scams or attempts to exploit the market will result in removal of your purchases and moderation.`,
    // type 'queue' = goes into the queue after the buyer fills the form (ads etc.)
    // type 'role'  = bot gives roleId straight away
    // gamepassId   = the Roblox game pass the bot looks for in the buyer's inventory (REQUIRED)
    items: [
      { id: 'sample_ad', label: 'Advertisement', price: '100 Robux', desc: 'Have your advertisement posted in our community. Fill in the content, the time and the day you want it posted.',
        type: 'queue', gamepassId: '',
        fields: [
          { id: 'content', label: 'Advertisement content', long: true },
          { id: 'time', label: 'Post time (e.g. 6:00 PM EST)' },
          { id: 'day', label: 'Post day (e.g. Saturday)' },
        ] },
      { id: 'sample_role', label: 'Sample Role Perk', price: '250 Robux', desc: 'Replace me in src/content.js', type: 'role', gamepassId: '', roleId: '' },
    ],
  },

  discordRules: `**(1) Callsign Format**
- Department members must use the correct nickname format: \`Callsign | ROBLOX Username\`
- Example: \`100 | Notbruce\`
- Do not use callsigns, ranks, or tags you do not hold.

**(2) Voice Chat Usage**
- This is a VC-only server.
- If you are roleplaying, you must be in the proper voice channel and use your mic.
- Do not stay muted/deafened to avoid communication.

**(3) Community Respect**
- Treat all members respectfully.
- Follow staff directions.
- No harassment, baiting, hostility, or public drama.

**(4) NSFW Content**
- No pornography, sexual content, nudity, graphic gore, or other inappropriate material.
- This includes images, audio, avatars, decals, and links.

**(5) Unnecessary Mentions**
- Do not ping HRs or staff unnecessarily.
- Use tickets for support or management issues unless told otherwise.

**(6) Channel Usage**
- Use channels only for their intended purpose.
- No off-topic posting, spam, or support issues in the wrong channels.

**(6a) Spam**
- Do not flood channels with repeated messages, emojis, reactions, or copy-paste clutter.

**(7) Public Disputes**
- Do not argue punishments or staff decisions in public channels.
- Use the proper ticket or appeal process.

**(8) Advertising**
- Do not advertise other servers, groups, services, or communities without permission.

**(9) Common-Sense Clause**
- Staff may moderate any behavior that disrupts the server or harms the community, even if not written exactly above.

**(10) Automated Moderation & Strikes**
- Our AI-assisted security system reads chat and removes swearing, slurs, threats, spam, scams, phishing and fake staff / support messages automatically.
- Every violation is a **strike**. You are sent a DM each time and the owners are notified.
- **3 strikes:** 30 minute timeout · **6 strikes:** 24 hour timeout · **9 strikes:** kick · **12 strikes:** temporary ban · **15 strikes:** permanent ban.
- Scams, phishing and slurs / threats count for more than one strike.
- Staff review every action. Think a strike is a mistake? Open an assistance ticket. Do not argue it in public chat.
- Raiding, nuking, mass-banning or adding unauthorised bots will get you jailed immediately by the security system.`,

  // Each entry is one rule block; they are split into pages automatically (Previous / Next buttons).
  gameRules: [
`**(1) Random Deathmatch (RDM)**
- Do not attack, injure, or kill anyone without valid in-character reason and escalation.
- Deadly force must fit the scene.`,
`**(2) Vehicle Deathmatch (VDM)**
- Do not use vehicles as weapons without valid roleplay reason.
- No unrealistic ramming, running people over, or destroying vehicles to win scenes.`,
`**(3) Fail Roleplay (FRP)**
- Roleplay your actions, injuries, age, and limitations realistically.
- Do not pull items from nowhere or ignore injuries/restraints.`,
`**(4) No Intent to Roleplay (NITRP)**
- Do not join just to troll, bait, farm reactions, or create bad scenes.
- All scenes must have believable character motive.`,
`**(5) Passive Roleplay**
- Keep roleplay realistic, grounded, and reasonable.
- No pointless shootouts, chaos scenes, or forced priorities.`,
`**(6) Realistic Driving**
- Drive realistically for the vehicle, road, and situation.
- No GTA driving, constant wrong-way driving, or unrealistic off-roading.`,
`**(7) Character Standards**
- Characters must look and sound realistic.
- Civilians may not wear tactical gear without valid approval.
- Department members must wear proper uniforms and approved gear.

**(7a) Department Gear**
- Use only the uniform, rank, and equipment authorized for your department.
- LEO may only use approved duty-belt accessories unless authorized otherwise.`,
`**(8) Impersonation**
- Civilians may not impersonate law enforcement, fire, EMS, or staff.
- No fake traffic stops, fake lights, or false authority.`,
`**(9) Leaving to Avoid Roleplay**
- Do not leave, reset, switch teams, or crash intentionally to avoid a scene.
- If you must leave, notify those involved when possible.`,
`**(10) Metagaming**
- Do not use information your character did not learn in roleplay.
- No scanner use, RTO listening, stream sniping, or outside comms advantage.`,
`**(11) Scene Interference**
- Do not involve yourself in scenes you were not part of without valid in-character reason.
- No third-party backup unless it is justified in roleplay.`,
`**(12) Fear Roleplay / Value of Life**
- Act like your character values their life.
- Do not act fearless in situations where a normal person would comply.`,
`**(13) New Life Rule (NLR)**
- If your character dies, do not return to the scene or use knowledge from that death.`,
`**(14) Combat Logging / Stalling**
- Do not stall scenes, rule-lawyer mid-scene, or avoid outcomes through delays.
- Finish the scene, then report issues after.`,
`**(15) Pointless Mod Calls**
- Do not make mod calls that ruin good scenes.
- If there was a previously well running scene, you are prohibited from calling a mod for minor non-scene breaking infractions.`,
`**(16) Animal Roleplay**
- You are not allowed to use any animal as your avatar. Always ensure that you have a realistic avatar.
- This includes all forms of a non-human avatar. All avatars must resemble a human.`,
`**(17) Common-Sense Clause**
- Staff may punish behavior that clearly harms realism, fairness, or roleplay quality, even if not listed word-for-word.`,
`**(18) Yield to Emergency ELS**
- Everyone must yield to any emergency vehicle with its overhead lights active, no matter which team you are on. Pull over to the right side of the road.
- LEO must yield to FD regardless of priority code response or what they are doing.
- Yielding applies in every lane, including oncoming and outbound traffic.`,
`**(19) Priority Scenes**
- You must have priority before starting a high-impact scene that needs a large-scale response, such as major robberies, hostage situations, barricaded suspects, vehicle pursuits, or shootings involving officers or civilians.
- A priority scene is limited to 4 people and 2 vehicles.
- Civilians may not join the RTO, meaning you cannot take an officer's radio.
- Anyone on an LEO, FD, or DOT team cannot take part in a priority scene.`,
  ],
};
