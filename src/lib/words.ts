import { __t } from './i18n'

/** "1 piece", "3 pieces". The plural defaults to the word plus "s". */
export const count = (n: number, one: string, many = `${one}s`) => __t(`{0} ${many}`, [n], n, `{0} ${one}`)
