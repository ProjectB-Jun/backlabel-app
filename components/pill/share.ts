/** 링크를 메신저로 보내요. 보내기 창이 없는 브라우저에서는 복사해요. 서버를 거치지 않아요. */
export type ShareResult = "shared" | "copied" | "stopped" | "failed";

export async function copyLink(url: string): Promise<ShareResult> {
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    return "failed";
  }
}

export async function shareLink(content: { title: string; text: string; url: string }): Promise<ShareResult> {
  if (typeof navigator.share !== "function") return copyLink(content.url);
  try {
    await navigator.share(content);
    return "shared";
  } catch (error) {
    // 보내기 창을 그냥 닫은 것은 오류가 아니에요.
    return error instanceof DOMException && error.name === "AbortError" ? "stopped" : copyLink(content.url);
  }
}
