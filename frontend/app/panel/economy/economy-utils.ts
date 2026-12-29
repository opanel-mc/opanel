import { sendPostRequest, toastError } from "@/lib/api";
import { $ } from "@/lib/i18n";

export const ECONOMY_KEY = "/api/economy";

interface AmountRequestBody {
  amount: number
}

export async function createAccount(uuid: string) {
  try {
    await sendPostRequest(`/api/economy/create-account?uuid=${encodeURIComponent(uuid)}`);
    return true;
  } catch (e: any) {
    toastError(e, $("economy.create-account.error"), [
      [400, $("common.error.400")],
      [401, $("common.error.401")],
      [404, $("economy.error.404")],
      [409, $("economy.create-account.error.409")],
      [500, $("common.error.500")],
      [503, $("economy.error.503")]
    ]);
    return false;
  }
}

export async function deposit(uuid: string, amount: number) {
  try {
    const body: AmountRequestBody = { amount };
    await sendPostRequest(`/api/economy/deposit?uuid=${encodeURIComponent(uuid)}`, body);
    return true;
  } catch (e: any) {
    toastError(e, $("economy.deposit.error"), [
      [400, $("common.error.400")],
      [401, $("common.error.401")],
      [404, $("economy.error.404")],
      [409, e.response?.data?.error || $("economy.error.409")],
      [500, $("common.error.500")],
      [503, $("economy.error.503")]
    ]);
    return false;
  }
}

export async function withdraw(uuid: string, amount: number) {
  try {
    const body: AmountRequestBody = { amount };
    await sendPostRequest(`/api/economy/withdraw?uuid=${encodeURIComponent(uuid)}`, body);
    return true;
  } catch (e: any) {
    toastError(e, $("economy.withdraw.error"), [
      [400, $("common.error.400")],
      [401, $("common.error.401")],
      [404, $("economy.error.404")],
      [409, e.response?.data?.error || $("economy.error.409")],
      [500, $("common.error.500")],
      [503, $("economy.error.503")]
    ]);
    return false;
  }
}
