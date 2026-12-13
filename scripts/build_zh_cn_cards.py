#!/usr/bin/env python3
"""Build a searchable Simplified Chinese card index from the supplied folders.

Install the image helper with `python3 -m pip install -r scripts/requirements-artwork.txt`
before running this script. Cards marked as deleted, malformed records, and cards
without a matching local PNG are left out of the generated index.
"""

from __future__ import annotations

import json
import hashlib
import re
import csv
import argparse
from collections import defaultdict
from pathlib import Path
from typing import Any

from PIL import Image, ImageChops, ImageStat


ROOT = Path(__file__).resolve().parents[1]
JSON_DIR = ROOT / "pokemon_cards_json"
IMAGE_DIR = ROOT / "pokemon_cards_image"
OUTPUT_PATH = ROOT / "data" / "zh-cn-cards.json"
DEFAULT_POKEDEX_CSV = Path.home() / "Downloads" / "宝可梦全国图鉴.csv"
AUTO_GROUP_THRESHOLD = 0.925
# 宝石包会因闪面、纹理和版式显著改变卡图像素，降低阈值以保留相同插图组。
GEM_BOOSTER_THRESHOLD = 0.85

CATEGORY_ORDER = [
    "草", "火", "水", "雷", "超", "斗", "恶", "钢", "妖", "龙", "无色",
    "物品", "宝可梦道具", "支援者", "竞技场", "特殊能量", "基本能量",
]
ATTRIBUTE_LABELS = {
    "1": "草", "2": "火", "3": "水", "4": "雷", "5": "超", "6": "斗",
    "7": "恶", "8": "钢", "9": "妖", "10": "龙", "11": "无色",
}
IGNORED_TEXT_KEYS = {"imgUrl", "cdnImgUrl", "commodityCodeImgUrl", "imageUrl"}


def clean(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def text_leaves(value: Any, key: str = "") -> list[str]:
    if key in IGNORED_TEXT_KEYS:
        return []
    if isinstance(value, dict):
        return [part for child_key, child in value.items() for part in text_leaves(child, child_key)]
    if isinstance(value, list):
        return [part for child in value for part in text_leaves(child)]
    if isinstance(value, (str, int, float)) and not isinstance(value, bool):
        result = clean(value)
        return [result] if result else []
    return []


def flatten(value: Any) -> str:
    return "；".join(text_leaves(value))


def stage_number(value: Any) -> int:
    text = clean(value)
    if "基础" in text or "初始" in text:
        return 0
    match = re.search(r"([12])\s*阶", text)
    return int(match.group(1)) if match else 9


def card_category(data: dict[str, Any]) -> str:
    card_type = clean(data.get("cardType"))
    if card_type == "1":
        return ATTRIBUTE_LABELS.get(clean(data.get("attribute")), "未分类")
    if card_type == "2":
        return clean(data.get("trainerTypeText")) or "未分类"
    if card_type == "3":
        return clean(data.get("energyTypeText")) or "未分类"
    return "未分类"


def product_names(data: dict[str, Any]) -> list[str]:
    products = data.get("commodityList")
    if not isinstance(products, list):
        return []
    return list(dict.fromkeys(
        name for item in products if isinstance(item, dict)
        if (name := clean(item.get("commodityName")))
    ))


def product_codes(data: dict[str, Any]) -> list[str]:
    products = data.get("commodityList")
    if not isinstance(products, list):
        return []
    return list(dict.fromkeys(
        code for item in products if isinstance(item, dict)
        if (code := clean(item.get("commodityCode")))
    ))


def is_gem_booster(data: dict[str, Any]) -> bool:
    return any(name.startswith("宝石包 VOL.") for name in product_names(data))


def detail_fields(data: dict[str, Any], pokedex_number: str) -> list[dict[str, str]]:
    fields: list[tuple[str, Any]] = [
        ("进化阶段", clean(data.get("evolveText"))),
        ("宝可梦分类", clean(data.get("pokemonCategory"))),
        ("图鉴编号", pokedex_number),
        ("弱点", " ".join(filter(None, [ATTRIBUTE_LABELS.get(clean(data.get("weaknessType")), clean(data.get("weaknessType"))), clean(data.get("weaknessFormula"))]))),
        ("抵抗力", " ".join(filter(None, [ATTRIBUTE_LABELS.get(clean(data.get("resistanceType")), clean(data.get("resistanceType"))), clean(data.get("resistanceFormula"))]))),
        ("撤退", data.get("retreatCost")),
        ("身高", data.get("height")),
        ("体重", data.get("weight")),
        ("画师", data.get("illustratorName")),
        ("卡牌说明", clean(data.get("ruleText"))),
        ("图鉴说明", clean(data.get("pokedexText"))),
        ("特性", data.get("cardFeatureItemList")),
        ("招式 / 能力", data.get("abilityItemList")),
        ("技能", data.get("skills")),
    ]
    return [{"label": label, "value": flatten(value) if isinstance(value, (dict, list)) else clean(value)}
            for label, value in fields if clean(flatten(value) if isinstance(value, (dict, list)) else value)]


def load_pokedex(csv_path: Path) -> dict[str, set[str]]:
    """Read species names and National Pokédex numbers from the supplied CSV."""
    by_name: dict[str, set[str]] = defaultdict(set)
    with csv_path.open("r", encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        required = {"全国图鉴编号", "中文名"}
        if not reader.fieldnames or not required.issubset(reader.fieldnames):
            raise ValueError(f"图鉴 CSV 缺少必要列：{', '.join(sorted(required))}")
        for row in reader:
            name = clean(row.get("中文名"))
            number_match = re.search(r"\d+", clean(row.get("全国图鉴编号")))
            if name and number_match:
                by_name[name].add(number_match.group(0).zfill(4))
    return by_name


def infer_pokedex_number(card_name: str, pokedex: dict[str, set[str]]) -> str:
    """Resolve a card title to one unambiguous species in the National Dex."""
    # A tag-team card has multiple species and no single correct sort number.
    if any(separator in card_name for separator in "&＆+＋/／、和与"):
        return ""

    matches = [name for name in pokedex if name and name in card_name]
    if not matches:
        return ""

    longest_length = max(map(len, matches))
    longest = [name for name in matches if len(name) == longest_length]
    if len(longest) != 1:
        return ""

    species_name = longest[0]
    # Names such as 仙子伊布 contain the shorter species name 伊布. Accept
    # nested matches, but reject titles that contain two distinct species.
    if any(name != species_name and name not in species_name for name in matches):
        return ""

    numbers = pokedex[species_name]
    return next(iter(numbers)) if len(numbers) == 1 else ""


def artwork_crop(image: Image.Image) -> Image.Image:
    width, height = image.size
    return image.crop((
        round(width * 0.06), round(height * 0.13),
        round(width * 0.94), round(height * 0.59),
    )).resize((96, 96), Image.Resampling.LANCZOS)


def image_similarity(left: Image.Image, right: Image.Image) -> float:
    diff = ImageChops.difference(left, right)
    mae = sum(ImageStat.Stat(diff).mean) / (len(diff.getbands()) * 255)
    return 1 - mae


def without_attack_damage(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            key: without_attack_damage(item)
            for key, item in value.items()
            if key not in {"abilityDamage", "damage"}
        }
    if isinstance(value, list):
        return [without_attack_damage(item) for item in value]
    return value


def comparison_key(data: dict[str, Any]) -> str:
    # Ignore damage values because they can be mis-entered; compare the remaining skill fields exactly.
    values = [
        data.get("cardName"),
        data.get("cardFeatureItemList") or [],
        without_attack_damage(data.get("abilityItemList") or []),
        data.get("skills") or [],
    ]
    return json.dumps(values, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def find_artwork_groups(records: list[dict[str, Any]], raw_by_id: dict[str, dict[str, Any]]) -> dict[str, str]:
    candidates: dict[str, list[str]] = defaultdict(list)
    for record in records:
        candidates[comparison_key(raw_by_id[record["id"]])].append(record["id"])

    artwork_ids: dict[str, str] = {record["id"]: f"art-{record['id']}" for record in records}
    comparisons = 0
    grouped_records = [items for items in candidates.values() if len(items) > 1]
    for group in grouped_records:
        clusters: list[dict[str, Any]] = []
        for card_id in group:
            path = IMAGE_DIR / f"{card_id}.png"
            try:
                with Image.open(path) as image:
                    crop = artwork_crop(image.convert("RGB"))
            except (OSError, ValueError):
                continue
            card_is_gem = is_gem_booster(raw_by_id[card_id])
            matching_cluster = None
            for cluster in clusters:
                comparisons += 1
                threshold = GEM_BOOSTER_THRESHOLD if card_is_gem or cluster["contains_gem"] else AUTO_GROUP_THRESHOLD
                if image_similarity(crop, cluster["anchor"]) >= threshold:
                    matching_cluster = cluster
                    break
            if matching_cluster is None:
                matching_cluster = {"anchor": crop, "ids": [], "contains_gem": card_is_gem}
                clusters.append(matching_cluster)
            else:
                matching_cluster["contains_gem"] = matching_cluster["contains_gem"] or card_is_gem
            matching_cluster["ids"].append(card_id)

        for cluster in clusters:
            stable_id = min(cluster["ids"], key=int)
            artwork_id = f"art-{stable_id}"
            for card_id in cluster["ids"]:
                artwork_ids[card_id] = artwork_id

    group_count = len(set(artwork_ids.values()))
    merged_count = len(records) - group_count
    print(f"同卡图识别：{comparisons:,} 次图像比较，合并 {merged_count:,} 张重复卡图。")
    return artwork_ids


def build_record(data: dict[str, Any], image_path: Path, pokedex: dict[str, set[str]]) -> dict[str, Any]:
    card_id = str(data["id"])
    category = card_category(data)
    card_type = clean(data.get("cardType"))
    regulation_mark = clean(data.get("regulationMarkText")) or "无标记"
    rarity = clean(data.get("rarityText")) or "未标注"
    products = product_names(data)
    codes = product_codes(data)
    code = clean(data.get("collectionNumber"))
    name = clean(data.get("cardName"))
    pokedex_number = clean(data.get("pokedexCode"))
    if not pokedex_number and card_type == "1":
        pokedex_number = infer_pokedex_number(name, pokedex)
    illustrator = data.get("illustratorName")
    if isinstance(illustrator, list):
        illustrator = "、".join(clean(name) for name in illustrator if clean(name))

    return {
        "id": card_id,
        "name": name,
        "image": image_path.relative_to(ROOT).as_posix(),
        "cardType": clean(data.get("cardTypeText")) or "未分类",
        "category": category,
        "categoryOrder": CATEGORY_ORDER.index(category) if category in CATEGORY_ORDER else len(CATEGORY_ORDER),
        "regulationMark": regulation_mark,
        "rarity": rarity,
        "collectionNumber": code,
        "pokedexNumber": pokedex_number,
        "stage": stage_number(data.get("evolveText")),
        "hp": data.get("hp"),
        "products": products,
        "productCodes": codes,
        "illustrator": clean(illustrator),
        "description": clean(data.get("ruleText")) or clean(data.get("pokedexText")),
        "details": detail_fields(data, pokedex_number),
        "collapseKey": hashlib.sha256(comparison_key(data).encode("utf-8")).hexdigest(),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="构建简体中文卡牌索引")
    parser.add_argument(
        "--pokedex-csv", type=Path, default=DEFAULT_POKEDEX_CSV,
        help="全国图鉴 CSV 路径（默认：~/Downloads/宝可梦全国图鉴.csv）",
    )
    args = parser.parse_args()
    pokedex = load_pokedex(args.pokedex_csv)

    records: list[dict[str, Any]] = []
    raw_by_id: dict[str, dict[str, Any]] = {}
    skipped_missing = 0
    skipped_invalid = 0
    skipped_image = 0

    for json_path in sorted(JSON_DIR.glob("*.json"), key=lambda path: int(path.stem) if path.stem.isdigit() else path.stem):
        try:
            root = json.loads(json_path.read_text(encoding="utf-8"))
            data = root.get("data") if isinstance(root, dict) else None
            if not isinstance(data, dict) or root.get("code") != 0 or not clean(data.get("cardName")):
                skipped_missing += 1
                continue
            card_id = str(data.get("id", ""))
            if not card_id.isdigit() or card_id != json_path.stem:
                skipped_invalid += 1
                continue
            image_path = IMAGE_DIR / f"{card_id}.png"
            if not image_path.is_file():
                skipped_image += 1
                continue
            records.append(build_record(data, image_path, pokedex))
            raw_by_id[card_id] = data
        except (OSError, ValueError, TypeError):
            skipped_invalid += 1

    artwork_ids = find_artwork_groups(records, raw_by_id)
    for record in records:
        record["artworkId"] = artwork_ids[record["id"]]

    OUTPUT_PATH.write_text(
        json.dumps(records, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(f"已生成 {OUTPUT_PATH.relative_to(ROOT)}，共 {len(records):,} 张卡牌。")
    print(f"跳过：不存在/删除 {skipped_missing:,}，无效 JSON {skipped_invalid:,}，缺少图片 {skipped_image:,}。")
    filled = sum(1 for record in records if record["pokedexNumber"])
    pokemon = sum(1 for record in records if record["cardType"] == "宝可梦")
    pokemon_missing = sum(1 for record in records if record["cardType"] == "宝可梦" and not record["pokedexNumber"])
    print(f"图鉴编号：{filled:,} 张卡已标注，宝可梦卡仍缺号 {pokemon_missing:,}/{pokemon:,} 张（含组合卡）。")


if __name__ == "__main__":
    main()
