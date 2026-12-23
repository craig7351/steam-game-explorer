const menu = document.querySelector(".menu");
const nav = document.querySelector("#nav");
function toggleNav(open) {
  nav.classList.toggle("show", open);
  menu.setAttribute("aria-expanded", String(open));
}
menu.onclick = () => toggleNav(!nav.classList.contains("show"));
document.addEventListener("click", (e) => {
  if (!menu.contains(e.target)) toggleNav(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && nav.classList.contains("show")) {
    toggleNav(false);
    menu.focus();
  }
});
const dialog = document.querySelector("dialog");
const stage = document.querySelector("#stage");
dialog.onclick = (e) => {
  if (e.target === dialog) dialog.close();
};
let objectUrl;
dialog.onclose = () => {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = undefined;
  stage.querySelector("video")?.pause();
  stage.replaceChildren();
};
document.querySelector(".screen").onclick = () => {
  const still = document.createElement("div");
  still.className = "still";
  still.append(document.querySelector(".screen img").cloneNode());
  stage.replaceChildren(still);
  dialog.showModal();
};
for (const button of document.querySelectorAll("[data-time]")) {
  button.onclick = () => {
    const video = document.createElement("video");
    video.controls = true;
    video.playsInline = true;
    video.setAttribute(
      "aria-label",
      "Game Explorer 操作示範，台灣華語合成旁白與繁體中文字幕",
    );
    video.src = "media/GameExplorer-Quickstart-zh-TW.mp4";
    const start = Number(button.dataset.time);
    if (start) {
      // Static hosts without byte-range support cannot seek until the file is local.
      video.addEventListener(
        "loadedmetadata",
        async () => {
          if (video.seekable.length && video.seekable.end(0) >= start) {
            video.currentTime = start;
            return;
          }
          video.pause();
          try {
            const response = await fetch(video.src);
            if (!response.ok) throw Error();
            const blob = await response.blob();
            if (!video.isConnected || !dialog.open) return;
            objectUrl = URL.createObjectURL(blob);
            video.src = objectUrl;
            video.currentTime = start;
          } catch {
            if (!video.isConnected) return;
          }
          video.play().catch(() => {});
        },
        { once: true },
      );
    }
    video.onerror = () => {
      const link = document.createElement("a");
      link.href = "media/GameExplorer-Quickstart-zh-TW.mp4";
      link.textContent = "無法在瀏覽器播放，請下載操作影片";
      link.style = "display:block;padding:32px;text-align:center";
      stage.replaceChildren(link);
    };
    stage.replaceChildren(video);
    dialog.showModal();
    video.play().catch(() => {
      /* Native controls remain available if autoplay is disabled. */
    });
  };
}
