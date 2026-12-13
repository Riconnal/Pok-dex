#!/usr/bin/env python3
"""Group same-card artwork and write artworkId values into data/cards.json.

Cards are compared only when their name, trait, and all skill fields match.
The script also exports a name-sorted inventory with every card image URL.

Requires Pillow: python3 -m pip install Pillow
"""

from __future__ import annotations

import hashlib
import json
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from PIL import Image, ImageChops, ImageStat


ROOT = Path(__file__).resolve().parents[1]
CARDS_PATH = ROOT / "data" / "cards.json"
INVENTORY_PATH = ROOT / "data" / "card-artwork-inventory.json"
CACHE_DIR = Path(tempfile.gettempdir()) / "pok-dex-artwork-cache"
USER_AGENT = "Pok-dex artwork grouping helper/1.0"
AUTO_GROUP_THRESHOLD = 0.925
# Confirmed same illustration despite foil/layout changes that lower pixel similarity.
FORCE_SAME_ARTWORK_GROUPS = [
    {"card-M3-104", "card-MBD-15"},  # ワンダーパッチ: foil/print layout variation
]


def card_name(card: dict) -> str:
    return str(card.get("name") or card.get("名称") or card.get("宝可梦中文名称") or "")


def compare_key(card: dict) -> tuple:
    # Only compare records with exact matching name, trait, and complete skill text.
    exact_fields = [key for key in card if key == "特性" or key.startswith("技能")]
    exact_fields.sort()
    return (card_name(card), *(str(card.get(key) or "") for key in exact_fields))


def image_cache_path(url: str) -> Path:
    suffix = Path(urllib.parse.urlparse(url).path).suffix or ".img"
    return CACHE_DIR / (hashlib.sha256(url.encode("utf-8")).hexdigest() + suffix)


def download_image(url: str) -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = image_cache_path(url)
    if path.exists():
        return
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    last_error = None
    for attempt in range(3):
        temp_path = path.with_suffix(path.suffix + ".part")
        try:
            with urllib.request.urlopen(request, timeout=12) as response, temp_path.open("wb") as out:
                out.write(response.read())
            temp_path.replace(path)
            return
        except (OSError, urllib.error.URLError) as error:
            last_error = error
            temp_path.unlink(missing_ok=True)
            time.sleep(0.5 * (attempt + 1))
    raise last_error


def get_image(url: str) -> Image.Image:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = image_cache_path(url)
    with Image.open(path) as image:
        return image.convert("RGB")


def artwork_crop(image: Image.Image) -> Image.Image:
    """Crop the illustration window, excluding most card text and rarity marks."""
    width, height = image.size
    return image.crop((
        round(width * 0.06), round(height * 0.13),
        round(width * 0.94), round(height * 0.59),
    )).resize((96, 96), Image.Resampling.LANCZOS)


def similarity(left: Image.Image, right: Image.Image) -> float:
    a, b = artwork_crop(left), artwork_crop(right)
    diff = ImageChops.difference(a, b)
    # MAE normalized to [0, 1]; strict threshold avoids merging merely similar art.
    mae = sum(ImageStat.Stat(diff).mean) / (3 * 255)
    return 1.0 - mae


def union_find(size: int):
    parent = list(range(size))

    def find(value: int) -> int:
        while parent[value] != value:
            parent[value] = parent[parent[value]]
            value = parent[value]
        return value

    def union(a: int, b: int) -> None:
        a, b = find(a), find(b)
        if a != b:
            parent[b] = a

    return find, union


def main() -> None:
    cards = json.loads(CARDS_PATH.read_text(encoding="utf-8"))
    cards.sort(key=lambda c: (card_name(c), str(c.get("id", ""))))

    by_comparable_fields = defaultdict(list)
    for index, card in enumerate(cards):
        by_comparable_fields[compare_key(card)].append(index)

    # Export the complete sorted link list before any network requests.
    link_inventory = [{
        "name": card_name(card),
        "cardId": card.get("id"),
        "rarity": card.get("稀有度") or card.get("rarity") or "",
        "imageUrl": card.get("image") or card.get("卡牌图片") or "",
        "comparisonGroup": list(compare_key(card)),
    } for card in cards]
    INVENTORY_PATH.write_text(json.dumps({"cards": link_inventory, "comparisons": [], "failures": []},
                                         ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    find, union = union_find(len(cards))
    review_pairs = []
    failures = []
    processed_urls = {}
    forced_pairs = {
        frozenset((left, right))
        for group in FORCE_SAME_ARTWORK_GROUPS
        for left in group
        for right in group
        if left != right
    }
    candidate_urls = sorted({
        cards[i].get("image") for indexes in by_comparable_fields.values() if len(indexes) > 1
        for i in indexes if cards[i].get("image")
    })
    print(f"待下载候选卡图：{len(candidate_urls)} 张", flush=True)
    with ThreadPoolExecutor(max_workers=12) as pool:
        futures = {pool.submit(download_image, url): url for url in candidate_urls}
        for completed, future in enumerate(as_completed(futures), 1):
            url = futures[future]
            try:
                future.result()
            except (OSError, urllib.error.URLError) as error:
                failures.append({"imageUrl": url, "error": str(error)})
            if completed % 50 == 0 or completed == len(futures):
                print(f"卡图下载进度：{completed}/{len(futures)}", flush=True)

    for key, indexes in by_comparable_fields.items():
        eligible = [i for i in indexes if cards[i].get("image")]
        if len(eligible) < 2:
            continue
        loaded = {}
        for i in eligible:
            url = cards[i]["image"]
            try:
                if url not in processed_urls:
                    processed_urls[url] = get_image(url)
                loaded[i] = processed_urls[url]
            except (OSError, urllib.error.URLError, ValueError) as error:
                print(f"图片读取失败，跳过 {cards[i].get('id')}: {error}")
                failures.append({"cardId": cards[i].get("id"), "imageUrl": url, "error": str(error)})
        for offset, left_index in enumerate(eligible):
            if left_index not in loaded:
                continue
            for right_index in eligible[offset + 1:]:
                if right_index not in loaded:
                    continue
                score = similarity(loaded[left_index], loaded[right_index])
                card_ids = [cards[left_index].get("id"), cards[right_index].get("id")]
                manually_confirmed = frozenset(card_ids) in forced_pairs
                auto_grouped = score >= AUTO_GROUP_THRESHOLD or manually_confirmed
                if auto_grouped:
                    union(left_index, right_index)
                review_pairs.append({
                    "name": key[0],
                    "cardIds": card_ids,
                    "images": [cards[left_index].get("image"), cards[right_index].get("image")],
                    "similarity": round(score, 5),
                    "autoGrouped": auto_grouped,
                    "manuallyConfirmed": manually_confirmed,
                })

    if failures:
        INVENTORY_PATH.write_text(json.dumps({
            "cards": link_inventory,
            "comparisons": review_pairs,
            "failures": failures,
        }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"已导出全部卡图链接；{len(failures)} 张待比对图片无法读取，因此未写入 artworkId。")
        print(f"清单与失败原因：{INVENTORY_PATH.relative_to(ROOT)}")
        return

    clusters = defaultdict(list)
    for index, card in enumerate(cards):
        clusters[find(index)].append(index)
    sorted_clusters = sorted(
        clusters.values(),
        key=lambda indexes: (card_name(cards[indexes[0]]), str(cards[indexes[0]].get("id", ""))),
    )

    inventory = []
    for serial, indexes in enumerate(sorted_clusters, 1):
        artwork_id = f"art-{serial:04d}"
        for index in indexes:
            cards[index]["artworkId"] = artwork_id
        inventory.append({
            "artworkId": artwork_id,
            "name": card_name(cards[indexes[0]]),
            "cardIds": [cards[i].get("id") for i in indexes],
            "imageUrls": [cards[i].get("image", "") for i in indexes],
            "rarities": sorted({str(cards[i].get("稀有度") or cards[i].get("rarity") or "") for i in indexes} - {""}),
            "comparisonGroup": list(compare_key(cards[indexes[0]])),
        })

    # Preserve the original card order; only add/update the requested field.
    original = json.loads(CARDS_PATH.read_text(encoding="utf-8"))
    ids_to_artwork = {card.get("id"): card["artworkId"] for card in cards}
    for card in original:
        card["artworkId"] = ids_to_artwork[card.get("id")]
    CARDS_PATH.write_text(json.dumps(original, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    INVENTORY_PATH.write_text(json.dumps({
        "cards": link_inventory,
        "artworkGroups": inventory,
        "comparisons": review_pairs,
        "failures": [],
        "settings": {
            "similarityMetric": "illustration-crop MAE",
            "autoGroupThreshold": AUTO_GROUP_THRESHOLD,
            "manualOverrides": [sorted(group) for group in FORCE_SAME_ARTWORK_GROUPS],
        },
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    grouped = sum(len(group) > 1 for group in sorted_clusters)
    print(f"已处理 {len(cards)} 张卡；分为 {len(sorted_clusters)} 个 artworkId 组，其中合并组 {grouped} 个。")
    print(f"卡图链接清单：{INVENTORY_PATH.relative_to(ROOT)}")
    print("比较明细包含每对相似度与是否自动合并，可人工复核阈值附近的结果。")


if __name__ == "__main__":
    main()
