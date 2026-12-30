import type { GameAction, VrmBodyAction } from '@mika/sdk/contracts'
import type { TranslationDict } from '@mika/sdk/i18n'
import { GAME_PAGES } from './game-catalog'

type I18nKey = keyof TranslationDict

const EVERYDAY_PAGES = [
  {
    id: 'dances',
    titleKey: 'shell.emotes.page.dances',
    emotes: [
      { id: 'six-seven', labelKey: 'shell.emotes.sixSeven' },
      { id: 'floss', labelKey: 'shell.emotes.floss' },
      { id: 'dab', labelKey: 'shell.emotes.dab' },
      { id: 'robot', labelKey: 'shell.emotes.robot' },
      { id: 'disco', labelKey: 'shell.emotes.disco' },
      { id: 'air-guitar', labelKey: 'shell.emotes.airGuitar' },
      { id: 'groove', labelKey: 'shell.emotes.groove' },
      { id: 'orange-justice', labelKey: 'shell.emotes.orange' },
    ],
  },
  {
    id: 'gestures',
    titleKey: 'shell.emotes.page.gestures',
    emotes: [
      { id: 'wave', labelKey: 'shell.emotes.wave' },
      { id: 'heart', labelKey: 'shell.emotes.heart' },
      { id: 'laugh', labelKey: 'shell.emotes.laugh' },
      { id: 'thumbs-up', labelKey: 'shell.emotes.thumbsUp' },
      { id: 'tada', labelKey: 'shell.emotes.tada' },
      { id: 'facepalm', labelKey: 'shell.emotes.facepalm' },
      { id: 'throw-tomato', labelKey: 'shell.emotes.tomato' },
      { id: 'senbonzakura', labelKey: 'shell.emotes.senbonzakura' },
    ],
  },
  {
    id: 'throws',
    titleKey: 'shell.emotes.page.throws',
    emotes: [
      { id: 'snowball', labelKey: 'shell.emotes.snowball' },
      { id: 'pie', labelKey: 'shell.emotes.pie' },
      { id: 'water-balloon', labelKey: 'shell.emotes.waterBalloon' },
      { id: 'paint-splash', labelKey: 'shell.emotes.paint' },
      { id: 'glass-punch', labelKey: 'shell.emotes.punch' },
      { id: 'energy-blast', labelKey: 'shell.emotes.energy' },
      { id: 'fireball', labelKey: 'shell.emotes.fireball' },
      { id: 'card-throw', labelKey: 'shell.emotes.cards' },
    ],
  },
  {
    id: 'party',
    titleKey: 'shell.emotes.page.party',
    emotes: [
      { id: 'confetti-cannon', labelKey: 'shell.emotes.confetti' },
      { id: 'blow-kiss', labelKey: 'shell.emotes.kiss' },
      { id: 'soap-bubbles', labelKey: 'shell.emotes.bubbles' },
      { id: 'sparkler', labelKey: 'shell.emotes.sparkler' },
      { id: 'open-gift', labelKey: 'shell.emotes.gift' },
      { id: 'balloons', labelKey: 'shell.emotes.balloons' },
      { id: 'toast', labelKey: 'shell.emotes.toast' },
      { id: 'offer-rose', labelKey: 'shell.emotes.rose' },
    ],
  },
  {
    id: 'magic',
    titleKey: 'shell.emotes.page.magic',
    emotes: [
      { id: 'magic-wand', labelKey: 'shell.emotes.wand' },
      { id: 'lightning-call', labelKey: 'shell.emotes.lightning' },
      { id: 'crystal-ball', labelKey: 'shell.emotes.crystal' },
      { id: 'juggle', labelKey: 'shell.emotes.juggle' },
      { id: 'coin-flip', labelKey: 'shell.emotes.coin' },
      { id: 'level-up', labelKey: 'shell.emotes.levelUp' },
      { id: 'sing', labelKey: 'shell.emotes.sing' },
      { id: 'umbrella', labelKey: 'shell.emotes.umbrella' },
    ],
  },
  {
    id: 'snacks',
    titleKey: 'shell.emotes.page.snacks',
    emotes: [
      { id: 'ramen', labelKey: 'shell.emotes.ramen' },
      { id: 'ice-cream', labelKey: 'shell.emotes.iceCream' },
      { id: 'popcorn', labelKey: 'shell.emotes.popcorn' },
      { id: 'birthday-cake', labelKey: 'shell.emotes.birthdayCake' },
      { id: 'hot-cocoa', labelKey: 'shell.emotes.cocoa' },
      { id: 'boba', labelKey: 'shell.emotes.boba' },
      { id: 'watermelon', labelKey: 'shell.emotes.watermelon' },
      { id: 'pizza', labelKey: 'shell.emotes.pizza' },
    ],
  },
  {
    id: 'play',
    titleKey: 'shell.emotes.page.play',
    emotes: [
      { id: 'gaming', labelKey: 'shell.emotes.gaming' },
      { id: 'basketball', labelKey: 'shell.emotes.basketball' },
      { id: 'yo-yo', labelKey: 'shell.emotes.yoYo' },
      { id: 'paper-plane', labelKey: 'shell.emotes.paperPlane' },
      { id: 'cupid', labelKey: 'shell.emotes.cupid' },
      { id: 'magic-cube', labelKey: 'shell.emotes.magicCube' },
      { id: 'pom-poms', labelKey: 'shell.emotes.pomPoms' },
      { id: 'gg-sign', labelKey: 'shell.emotes.ggSign' },
    ],
  },
  {
    id: 'stage',
    titleKey: 'shell.emotes.page.stage',
    emotes: [
      { id: 'photo', labelKey: 'shell.emotes.photo' },
      { id: 'light-sword', labelKey: 'shell.emotes.lightSword' },
      { id: 'maracas', labelKey: 'shell.emotes.maracas' },
      { id: 'folding-fan', labelKey: 'shell.emotes.foldingFan' },
      { id: 'sky-lantern', labelKey: 'shell.emotes.skyLantern' },
      { id: 'butterfly', labelKey: 'shell.emotes.butterfly' },
      { id: 'plush-hug', labelKey: 'shell.emotes.plushHug' },
      { id: 'grow-flower', labelKey: 'shell.emotes.growFlower' },
    ],
  },
  {
    id: 'holidays',
    titleKey: 'shell.emotes.page.holidays',
    emotes: [
      { id: 'santa-gift', labelKey: 'shell.emotes.santaGift' },
      { id: 'christmas-tree', labelKey: 'shell.emotes.christmasTree' },
      { id: 'fireworks', labelKey: 'shell.emotes.fireworks' },
      { id: 'countdown', labelKey: 'shell.emotes.countdown' },
      { id: 'easter-egg', labelKey: 'shell.emotes.easterEgg' },
      { id: 'egg-hunt', labelKey: 'shell.emotes.eggHunt' },
      { id: 'love-letter', labelKey: 'shell.emotes.loveLetter' },
      { id: 'chocolate-box', labelKey: 'shell.emotes.chocolateBox' },
    ],
  },
  {
    id: 'revelry',
    titleKey: 'shell.emotes.page.revelry',
    emotes: [
      { id: 'carnival', labelKey: 'shell.emotes.carnival' },
      { id: 'tambourine', labelKey: 'shell.emotes.tambourine' },
      { id: 'fishing-game', labelKey: 'shell.emotes.fishingGame' },
      { id: 'bonfire', labelKey: 'shell.emotes.bonfire' },
      { id: 'pumpkin', labelKey: 'shell.emotes.pumpkin' },
      { id: 'ghost', labelKey: 'shell.emotes.ghost' },
      { id: 'd20', labelKey: 'shell.emotes.d20' },
      { id: 'potion', labelKey: 'shell.emotes.potion' },
    ],
  },
  {
    id: 'morning',
    titleKey: 'shell.emotes.page.morning',
    emotes: [
      { id: 'alarm-clock', labelKey: 'shell.emotes.alarmClock' },
      { id: 'shower', labelKey: 'shell.emotes.shower' },
      { id: 'brush-teeth', labelKey: 'shell.emotes.brushTeeth' },
      { id: 'comb-hair', labelKey: 'shell.emotes.combHair' },
      { id: 'hair-dryer', labelKey: 'shell.emotes.hairDryer' },
      { id: 'lipstick', labelKey: 'shell.emotes.lipstick' },
      { id: 'perfume', labelKey: 'shell.emotes.perfume' },
      { id: 'toaster', labelKey: 'shell.emotes.toaster' },
    ],
  },
  {
    id: 'chores',
    titleKey: 'shell.emotes.page.chores',
    emotes: [
      { id: 'sweep', labelKey: 'shell.emotes.sweep' },
      { id: 'vacuum', labelKey: 'shell.emotes.vacuum' },
      { id: 'wash-dishes', labelKey: 'shell.emotes.washDishes' },
      { id: 'ironing', labelKey: 'shell.emotes.ironing' },
      { id: 'hang-laundry', labelKey: 'shell.emotes.hangLaundry' },
      { id: 'clean-window', labelKey: 'shell.emotes.cleanWindow' },
      { id: 'pancake', labelKey: 'shell.emotes.pancake' },
      { id: 'chop-veggies', labelKey: 'shell.emotes.chopVeggies' },
    ],
  },
  {
    id: 'errands',
    titleKey: 'shell.emotes.page.errands',
    emotes: [
      { id: 'order-delivery', labelKey: 'shell.emotes.orderDelivery' },
      { id: 'hail-taxi', labelKey: 'shell.emotes.hailTaxi' },
      { id: 'drive-car', labelKey: 'shell.emotes.driveCar' },
      { id: 'bus-ride', labelKey: 'shell.emotes.busRide' },
      { id: 'shopping-bags', labelKey: 'shell.emotes.shoppingBags' },
      { id: 'selfie', labelKey: 'shell.emotes.selfie' },
      { id: 'phone-call', labelKey: 'shell.emotes.phoneCall' },
      { id: 'fighter-jet', labelKey: 'shell.emotes.fighterJet' },
    ],
  },
  {
    id: 'cosy',
    titleKey: 'shell.emotes.page.cosy',
    emotes: [
      { id: 'tummy-ache', labelKey: 'shell.emotes.tummyAche' },
      { id: 'sneeze', labelKey: 'shell.emotes.sneeze' },
      { id: 'drink-water', labelKey: 'shell.emotes.drinkWater' },
      { id: 'dumbbells', labelKey: 'shell.emotes.dumbbells' },
      { id: 'jump-rope', labelKey: 'shell.emotes.jumpRope' },
      { id: 'painting', labelKey: 'shell.emotes.painting' },
      { id: 'pet-cat', labelKey: 'shell.emotes.petCat' },
      { id: 'knitting', labelKey: 'shell.emotes.knitting' },
    ],
  },
  {
    id: 'weather',
    titleKey: 'shell.emotes.page.weather',
    emotes: [
      { id: 'feel-cold', labelKey: 'shell.emotes.feelCold' },
      { id: 'feel-hot', labelKey: 'shell.emotes.feelHot' },
      { id: 'gale', labelKey: 'shell.emotes.gale' },
      { id: 'snow-day', labelKey: 'shell.emotes.snowDay' },
    ],
  },
  {
    id: 'routine',
    titleKey: 'shell.emotes.page.routine',
    emotes: [
      { id: 'wake-up', labelKey: 'shell.emotes.wakeUp' },
      { id: 'nap', labelKey: 'shell.emotes.nap' },
      { id: 'bedtime', labelKey: 'shell.emotes.bedtime' },
      { id: 'water-glass', labelKey: 'shell.emotes.waterGlass' },
      { id: 'study', labelKey: 'shell.emotes.study' },
      { id: 'open-fridge', labelKey: 'shell.emotes.openFridge' },
    ],
  },
  {
    id: 'brazil-food',
    titleKey: 'shell.emotes.page.brazilFood',
    emotes: [
      { id: 'coxinha', labelKey: 'shell.emotes.coxinha' },
      { id: 'pastel', labelKey: 'shell.emotes.pastel' },
      { id: 'sugarcane-juice', labelKey: 'shell.emotes.sugarcaneJuice' },
      { id: 'pamonha', labelKey: 'shell.emotes.pamonha' },
      { id: 'brigadeiro', labelKey: 'shell.emotes.brigadeiro' },
      { id: 'cheese-bread', labelKey: 'shell.emotes.cheeseBread' },
      { id: 'chimarrao', labelKey: 'shell.emotes.chimarrao' },
      { id: 'cafezinho', labelKey: 'shell.emotes.cafezinho' },
    ],
  },
  {
    id: 'brazil-life',
    titleKey: 'shell.emotes.page.brazilLife',
    emotes: [
      { id: 'junina-dress', labelKey: 'shell.emotes.juninaDress' },
      { id: 'quadrilha', labelKey: 'shell.emotes.quadrilha' },
      { id: 'bonfire-dance', labelKey: 'shell.emotes.bonfireDance' },
      { id: 'pray', labelKey: 'shell.emotes.pray' },
      { id: 'dentist-fear', labelKey: 'shell.emotes.dentistFear' },
      { id: 'football', labelKey: 'shell.emotes.football' },
      { id: 'kite', labelKey: 'shell.emotes.kite' },
      { id: 'berimbau', labelKey: 'shell.emotes.berimbau' },
    ],
  },
] as const satisfies readonly {
  id: string
  titleKey: I18nKey
  emotes: readonly { id: VrmBodyAction; labelKey: I18nKey }[]
}[]

export type EmoteId = (typeof EVERYDAY_PAGES)[number]['emotes'][number]['id'] | GameAction
/** Either a text of the interface or, for a game, its own name. */
export type Emote = { id: EmoteId; labelKey: I18nKey } | { id: EmoteId; name: string }

export interface EmotePage {
  id: string
  titleKey: I18nKey
  /** Pages of a group share one tab. */
  group?: 'games'
  emotes: readonly Emote[]
}

/** The wheel, page by page, clockwise from the top. Eight per page: one for each number key. */
export const EMOTE_PAGES: readonly EmotePage[] = [...EVERYDAY_PAGES, ...GAME_PAGES]

export const emoteLabel = (emote: Emote, t: (key: I18nKey) => string): string =>
  'name' in emote ? emote.name : t(emote.labelKey)
