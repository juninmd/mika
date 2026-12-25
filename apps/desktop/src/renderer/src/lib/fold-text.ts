/** Lower case and no accents, so "trovao" finds "Trovão". */
export const foldText = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
