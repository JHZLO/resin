// The examples a page starts from, in its language.

import checkoutEn from "../examples/checkout.flow";
import checkoutJa from "../examples/ja/checkout.flow";
import orderJa from "../examples/ja/order.erd";
import refundJa from "../examples/ja/refund.flow";
import shopJa from "../examples/ja/shop.erd";
import checkoutKo from "../examples/ko/checkout.flow";
import orderKo from "../examples/ko/order.erd";
import refundKo from "../examples/ko/refund.flow";
import shopKo from "../examples/ko/shop.erd";
import orderEn from "../examples/order.erd";
import refundEn from "../examples/refund.flow";
import shopEn from "../examples/shop.erd";
import type { Words } from "../src/language.ts";
import { translator } from "./language.ts";

const EXAMPLES: Words = {
  [checkoutEn]: [checkoutKo, checkoutJa],
  [orderEn]: [orderKo, orderJa],
  [refundEn]: [refundKo, refundJa],
  [shopEn]: [shopKo, shopJa],
};
const t = translator(EXAMPLES);

export const checkout = t(checkoutEn);
export const order = t(orderEn);
export const refund = t(refundEn);
export const shop = t(shopEn);

/** An example nobody has changed, in the language of the page; null for any other source */
export function inThisLanguage(source: string): string | null {
  const example = Object.entries(EXAMPLES).find(([english, others]) => english === source || others.includes(source));
  return example ? t(example[0]) : null;
}
