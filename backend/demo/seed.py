"""Fills a local SQLite database with an invented demo wardrobe for trying out the UI.

    DATABASE_URL=sqlite:////abs/path/demo.db .venv/bin/python -m demo.seed

Refuses to run against anything but a SQLite file given explicitly in the environment, so it can
never write into a real database from `.env`. Login: demo@vesti-demo.de / demo1234
"""
from __future__ import annotations

import os
import sys
from datetime import datetime, timedelta, timezone

if not os.environ.get("DATABASE_URL", "").startswith("sqlite:"):
    sys.exit("DATABASE_URL must be set explicitly to a local sqlite file (sqlite:///...).")
# No S3 and no AI for the demo: images go into the database.
for key in ("S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "OPENROUTER_API_KEY"):
    os.environ[key] = ""

from app import models  # noqa: E402
from app.auth import hash_password  # noqa: E402
from app.database import Base, SessionLocal, engine  # noqa: E402
from app.migrations import run_migrations  # noqa: E402
from app.models import _create_thumbnail  # noqa: E402

from .images import phone_photo, rgb, studio_shot  # noqa: E402

EMAIL, PASSWORD = "demo@vesti-demo.de", "demo1234"
NOW = datetime.now(timezone.utc).replace(tzinfo=None)


def ago(days: int) -> datetime:
    return NOW - timedelta(days=days)


# name, category, color, material, pattern, style, occasion, season, brand, shape, opts, details, fav, qty, studio
CLOTHES = [
    ("Basic Tee weiß", "T-Shirt", "Weiß", "Baumwolle", "uni", "casual", "Alltag", "Sommer", "Uniqlo", "tshirt", {}, {"kragenform": "Rundhals", "aermellänge": "kurz", "passform": "regular"}, 0, 3, True),
    ("Basic Tee schwarz", "T-Shirt", "Schwarz", "Baumwolle", "uni", "casual", "Alltag", "ganzjährig", "Uniqlo", "tshirt", {}, {"kragenform": "Rundhals", "passform": "regular"}, 0, 2, True),
    ("Heavyweight Tee Navy", "T-Shirt", "Navy", "Bio-Baumwolle", "uni", "minimalistisch", "Freizeit", "Sommer", "COS", "tshirt", {}, {"passform": "relaxed"}, 1, 1, True),
    ("Tee Salbei", "T-Shirt", "Salbei", "Baumwolle", "uni", "leger", "Freizeit", "Sommer", "Arket", "tshirt", {}, {}, 0, 1, False),
    ("Oxford-Hemd hellblau", "Hemd", "Hellblau", "Baumwolle", "uni", "business", "Büro", "ganzjährig", "Ralph Lauren", "shirt", {}, {"kragenform": "Button-Down", "passform": "slim fit"}, 1, 1, True),
    ("Oxford-Hemd weiß", "Hemd", "Weiß", "Baumwolle", "uni", "business", "Büro", "ganzjährig", "Ralph Lauren", "shirt", {}, {"kragenform": "Button-Down"}, 0, 1, True),
    ("Streifenhemd", "Hemd", "Hellblau", "Popeline", "gestreift", "schick", "Büro", "Frühling", "COS", "shirt", {"accent": "stripes"}, {"kragenform": "Haifisch"}, 0, 1, True),
    ("Leinenhemd Ecru", "Hemd", "Ecru", "Leinen", "uni", "leger", "Urlaub", "Sommer", "Arket", "shirt", {}, {"aermellänge": "lang"}, 1, 1, True),
    ("Flanellhemd Rost", "Hemd", "Rost", "Flanell", "kariert", "casual", "Freizeit", "Herbst", "Carhartt WIP", "shirt", {}, {}, 0, 1, False),
    ("Polo Navy", "Poloshirt", "Navy", "Piqué", "uni", "schick", "Freizeit", "Sommer", "Lacoste", "polo", {}, {}, 0, 1, True),
    ("Strickpolo Creme", "Poloshirt", "Creme", "Feinstrick", "uni", "elegant", "Date", "Frühling", "Massimo Dutti", "polo", {}, {}, 1, 1, True),
    ("Longsleeve Grau", "Longsleeve", "Grau meliert", "Jersey", "uni", "casual", "Alltag", "Herbst", "Uniqlo", "longsleeve", {}, {}, 0, 1, False),
    ("Merino-Pullover Navy", "Pullover", "Navy", "Merinowolle", "uni", "minimalistisch", "Büro", "Winter", "Uniqlo", "knit", {}, {"kragenform": "Rundhals", "strickart": "Feinstrick"}, 1, 1, True),
    ("Kaschmir-Pullover Camel", "Pullover", "Camel", "Kaschmir", "uni", "elegant", "Date", "Winter", "COS", "knit", {}, {"strickart": "Feinstrick"}, 1, 1, True),
    ("Rollkragen Schwarz", "Rollkragenpullover", "Schwarz", "Merinowolle", "uni", "elegant", "Feier", "Winter", "Arket", "knit", {"turtleneck": True}, {}, 0, 1, True),
    ("Rollkragen Ecru", "Rollkragenpullover", "Ecru", "Wolle", "uni", "minimalistisch", "Alltag", "Winter", "COS", "knit", {"turtleneck": True}, {}, 0, 1, True),
    ("Hoodie Grau", "Hoodie", "Grau meliert", "Sweat", "uni", "streetwear", "Zuhause", "ganzjährig", "Nike", "hoodie", {}, {"kapuze": "ja"}, 0, 1, True),
    ("Hoodie Olive", "Hoodie", "Olive", "French Terry", "uni", "streetwear", "Freizeit", "Herbst", "Carhartt WIP", "hoodie", {}, {}, 0, 1, False),
    ("Sweatshirt Navy", "Sweatshirt", "Navy", "Sweat", "uni", "casual", "Alltag", "Herbst", "Champion", "knit", {}, {}, 0, 1, True),
    ("Cardigan Ecru", "Cardigan", "Ecru", "Grobstrick", "uni", "leger", "Freizeit", "Herbst", "Arket", "cardigan", {}, {"verschluss": "Knöpfe"}, 0, 1, True),
    ("Selvedge Jeans Indigo", "Jeans", "Indigo", "Denim", "uni", "casual", "Alltag", "ganzjährig", "Levi's", "pants", {"kind": "jeans"}, {"schnitt": "Straight", "waschung": "raw"}, 1, 1, True),
    ("Jeans Light Denim", "Jeans", "Light Denim", "Denim", "uni", "leger", "Freizeit", "Sommer", "Levi's", "pants", {"kind": "jeans"}, {"schnitt": "Relaxed"}, 0, 1, True),
    ("Jeans Schwarz", "Jeans", "Schwarz", "Denim", "uni", "rockig", "Party", "ganzjährig", "Acne Studios", "pants", {"kind": "jeans"}, {"schnitt": "Slim"}, 0, 1, False),
    ("Chino Beige", "Chino", "Beige", "Twill", "uni", "schick", "Büro", "Frühling", "Dockers", "pants", {"kind": "chino"}, {"schnitt": "Slim"}, 1, 1, True),
    ("Chino Navy", "Chino", "Navy", "Twill", "uni", "schick", "Büro", "ganzjährig", "Dockers", "pants", {"kind": "chino"}, {}, 0, 1, True),
    ("Chino Olive", "Chino", "Olive", "Twill", "uni", "casual", "Freizeit", "Herbst", "Arket", "pants", {"kind": "chino"}, {}, 0, 1, False),
    ("Wollhose Anthrazit", "Stoffhose", "Anthrazit", "Wolle", "uni", "business", "Business", "Winter", "Hugo Boss", "pants", {"kind": "dress"}, {"bügelfalte": "ja"}, 0, 1, True),
    ("Cargohose Khaki", "Cargohose", "Khaki", "Canvas", "uni", "streetwear", "Freizeit", "Frühling", "Carhartt WIP", "pants", {"kind": "cargo"}, {}, 0, 1, False),
    ("Jogginghose Anthrazit", "Jogginghose", "Anthrazit", "Sweat", "uni", "sportlich", "Zuhause", "ganzjährig", "Nike", "pants", {"kind": "jogger"}, {}, 0, 1, True),
    ("Leinenshorts Sand", "Shorts", "Sand", "Leinen", "uni", "leger", "Urlaub", "Sommer", "Massimo Dutti", "shorts", {}, {}, 0, 1, True),
    ("Blazer Navy", "Blazer", "Navy", "Wolle", "uni", "business", "Business", "ganzjährig", "Suitsupply", "jacket", {"kind": "blazer"}, {"knöpfe": "2"}, 1, 1, True),
    ("Leinenblazer Beige", "Blazer", "Beige", "Leinen", "uni", "elegant", "Hochzeit", "Sommer", "Suitsupply", "jacket", {"kind": "blazer"}, {}, 0, 1, True),
    ("Wollmantel Camel", "Mantel", "Camel", "Wolle", "uni", "elegant", "Büro", "Winter", "COS", "jacket", {"kind": "coat"}, {"länge": "knielang"}, 1, 1, True),
    ("Trenchcoat Beige", "Trenchcoat", "Beige", "Gabardine", "uni", "elegant", "Alltag", "Frühling", "Mango", "jacket", {"kind": "trench"}, {}, 0, 1, True),
    ("Jeansjacke", "Jeansjacke", "Denim", "Denim", "uni", "casual", "Freizeit", "Frühling", "Levi's", "jacket", {"kind": "denim"}, {}, 0, 1, True),
    ("Lederjacke Schwarz", "Lederjacke", "Schwarz", "Leder", "uni", "rockig", "Party", "Herbst", "AllSaints", "jacket", {"kind": "leather"}, {"lederart": "Lammnappa"}, 1, 1, True),
    ("Bomberjacke Olive", "Bomberjacke", "Olive", "Nylon", "uni", "streetwear", "Freizeit", "Herbst", "Alpha Industries", "jacket", {"kind": "bomber"}, {}, 0, 1, True),
    ("Parka Olive", "Parka", "Olive", "Baumwolle", "uni", "casual", "Alltag", "Winter", "Fjällräven", "jacket", {"kind": "parka"}, {"füllung": "Synthetik"}, 0, 1, True),
    ("Übergangsjacke Navy", "Übergangsjacke", "Navy", "Nylon", "uni", "sportlich", "Alltag", "Frühling", "Arket", "jacket", {"kind": "jacket"}, {}, 0, 1, False),
    ("Sneaker Weiß", "Sneaker", "Weiß", "Leder", "uni", "minimalistisch", "Alltag", "ganzjährig", "Common Projects", "shoe", {}, {"verschluss": "Schnürung"}, 1, 1, True),
    ("Sneaker Grau", "Sneaker", "Grau", "Wildleder", "uni", "sportlich", "Freizeit", "ganzjährig", "New Balance", "shoe", {"kind": "runner"}, {}, 0, 1, True),
    ("Runner Navy", "Laufschuhe", "Navy", "Mesh", "uni", "sportlich", "Sport", "ganzjährig", "Nike", "shoe", {"kind": "runner", "sole": (226, 226, 226)}, {}, 0, 1, False),
    ("Chelsea Boots Cognac", "Chelsea-Boots", "Cognac", "Wildleder", "uni", "schick", "Date", "Herbst", "Grenson", "shoe", {"kind": "chelsea"}, {}, 1, 1, True),
    ("Chelsea Boots Schwarz", "Chelsea-Boots", "Schwarz", "Leder", "uni", "rockig", "Party", "Winter", "Dr. Martens", "shoe", {"kind": "chelsea"}, {}, 0, 1, True),
    ("Penny Loafer Braun", "Loafer", "Dunkelbraun", "Leder", "uni", "elegant", "Business", "Frühling", "Crockett & Jones", "shoe", {"kind": "loafer"}, {}, 0, 1, True),
    ("Gürtel Cognac", "Gürtel", "Cognac", "Leder", "uni", "schick", "Büro", "ganzjährig", "Anderson's", "belt", {}, {"breite": "3 cm"}, 0, 1, True),
    ("Gürtel Schwarz", "Gürtel", "Schwarz", "Leder", "uni", "business", "Business", "ganzjährig", "Hugo Boss", "belt", {}, {}, 0, 1, False),
    ("Cap Navy", "Cap", "Navy", "Baumwolle", "uni", "casual", "Freizeit", "Sommer", "New Era", "cap", {}, {}, 0, 1, True),
    ("Beanie Rost", "Beanie", "Rost", "Merinowolle", "uni", "casual", "Alltag", "Winter", "Carhartt WIP", "cap", {"kind": "beanie"}, {}, 0, 1, True),
    ("Wollschal Bordeaux", "Schal", "Bordeaux", "Wolle", "uni", "elegant", "Alltag", "Winter", "Acne Studios", "scarf", {}, {}, 1, 1, True),
    ("Krawatte Navy", "Krawatte", "Navy", "Seide", "gestreift", "business", "Hochzeit", "ganzjährig", "Hugo Boss", "tie", {}, {}, 0, 1, True),
]

WATCHES = [
    dict(name="Seiko Presage Cocktail Time", brand="Seiko", model="Presage Cocktail Time", reference="SRPB43", year=2021, movement="Automatik", case_material="Edelstahl", case_diameter=40.5, case_thickness=11.8, lug_width=20, crystal="Hesalithglas / Acryl", water_resistance=50, complications=["Datum"], dial_color="Blau", band_type="Lederband", band_material="Kalbsleder", band_color="Braun", clasp="Dornschließe", style="Dress / Elegant", occasions=["Date", "Abendveranstaltung"], condition="sehr gut", box_papers="Box & Papiere", purchase_price=420, current_value=380, favorite=1, _dial="blau", _strap="braun"),
    dict(name="Tudor Black Bay 58", brand="Tudor", model="Black Bay Fifty-Eight", reference="M79030N", year=2022, movement="Automatik", case_material="Edelstahl", case_diameter=39, case_thickness=11.9, lug_width=20, crystal="Saphirglas", water_resistance=200, complications=["Drehbare Lünette"], dial_color="Schwarz", band_type="Gliederarmband", band_material="Edelstahl", band_color="Silber", clasp="Faltschließe", style="Taucheruhr", occasions=["Alltag", "Reise", "Wassersport"], condition="sehr gut", box_papers="Box & Papiere", purchase_price=3700, current_value=3500, favorite=1, serviced_at=None, service_interval_years=5, _dial="schwarz", _bracelet=True),
    dict(name="Hamilton Khaki Field", brand="Hamilton", model="Khaki Field Mechanical", reference="H69439931", year=2020, movement="Handaufzug", case_material="Edelstahl", case_diameter=38, case_thickness=9.5, lug_width=20, crystal="Saphirglas", water_resistance=50, complications=[], dial_color="Schwarz", band_type="NATO-Band", band_material="Nylon", band_color="Olive", clasp="NATO-Durchzug", style="Feld / Military", occasions=["Alltag", "Outdoor", "Freizeit"], condition="gut", box_papers="nur Box", purchase_price=495, current_value=430, _dial="schwarz", _strap="olive"),
    dict(name="Casio F-91W", brand="Casio", model="F-91W", reference="F-91W-1", year=2019, movement="Quarz", case_material="Kunststoff", case_diameter=35, case_thickness=8.5, lug_width=18, crystal="Kunststoffglas", water_resistance=30, complications=["Wecker", "Chronograph"], dial_color="Grau", band_type="Kautschukband", band_material="Kunststoff", band_color="Schwarz", clasp="Dornschließe", style="Digital", occasions=["Sport", "Freizeit"], condition="gebraucht", box_papers="ohne Zubehör", purchase_price=15, current_value=15, _dial="hellgrau", _strap="schwarz"),
    dict(name="Junghans max bill", brand="Junghans", model="max bill Automatic", reference="027/4700.02", year=2023, movement="Automatik", case_material="Edelstahl", case_diameter=38, case_thickness=10, lug_width=20, crystal="Saphirglas", water_resistance=30, complications=["Datum"], dial_color="Weiß", band_type="Milanaise", band_material="Edelstahl", band_color="Silber", clasp="Faltschließe", style="Business", occasions=["Büro", "Business", "Formell"], condition="neu", box_papers="Box & Papiere", purchase_price=1150, current_value=1050, _dial="weiß", _bracelet=True),
]

FRAGRANCES = [
    dict(name="Bleu de Chanel", brand="Chanel", concentration="Eau de Parfum", year=2014, audience="Herren", family="Holzig", secondary_family="Aromatisch / Kräutrig", top_notes=["Grapefruit", "Zitrone", "Minze"], heart_notes=["Ingwer", "Muskat", "Jasmin"], base_notes=["Weihrauch", "Zedernholz", "Sandelholz"], sillage="moderat", longevity="lang (6–10 h)", occasions=["Büro", "Date"], seasons=["ganzjährig"], time_of_day="Universal", bottle_size=100, fill_level=55, favorite=1, purchase_price=139, _liquid="hellblau", _form="rect"),
    dict(name="Terre d'Hermès", brand="Hermès", concentration="Eau de Toilette", year=2006, audience="Herren", family="Erdig / Vetiver", secondary_family="Frisch / Zitrisch", top_notes=["Orange", "Grapefruit"], heart_notes=["Pfeffer", "Pelargonie"], base_notes=["Vetiver", "Zedernholz", "Benzoe"], sillage="moderat", longevity="lang (6–10 h)", occasions=["Business", "Alltag"], seasons=["Herbst", "Frühling"], time_of_day="Tag", bottle_size=100, fill_level=30, favorite=1, purchase_price=115, _liquid="senf", _form="rect"),
    dict(name="Acqua di Giò", brand="Armani", concentration="Eau de Toilette", year=1996, audience="Herren", family="Aquatisch / Marin", top_notes=["Limette", "Bergamotte", "Neroli"], heart_notes=["Meeresnoten", "Jasmin", "Rosmarin"], base_notes=["Moschus", "Zedernholz", "Patchouli"], sillage="moderat", longevity="mittel (3–6 h)", occasions=["Urlaub", "Freizeit"], seasons=["Sommer"], time_of_day="Tag", bottle_size=50, fill_level=15, purchase_price=69, _liquid="hellblau", _form="tall"),
    dict(name="Spicebomb Extreme", brand="Viktor & Rolf", concentration="Eau de Parfum", year=2015, audience="Herren", family="Gewürzig", secondary_family="Tabak", top_notes=["Schwarzer Pfeffer", "Kümmel"], heart_notes=["Zimt", "Safran"], base_notes=["Tabak", "Vanille", "Bourbon"], sillage="kräftig", longevity="sehr lang (über 10 h)", occasions=["Date", "Party"], seasons=["Winter"], time_of_day="Abend", bottle_size=90, fill_level=70, purchase_price=98, _liquid="rost", _form="round", _cap=(30, 30, 32)),
    dict(name="Wood Sage & Sea Salt", brand="Jo Malone", concentration="Eau de Cologne", year=2014, audience="Unisex", family="Aromatisch / Kräutrig", top_notes=["Ambrette"], heart_notes=["Meersalz"], base_notes=["Salbei", "Grapefruit"], sillage="dezent", longevity="kurz (unter 3 h)", occasions=["Alltag", "Zuhause"], seasons=["Frühling", "Sommer"], time_of_day="Tag", bottle_size=30, fill_level=80, purchase_price=72, _liquid="salbei", _form="rect", _cap=(206, 196, 180)),
    dict(name="Tobacco Vanille", brand="Tom Ford", concentration="Eau de Parfum", year=2007, audience="Unisex", family="Orientalisch / Amber", secondary_family="Tabak", top_notes=["Tabakblatt", "Gewürze"], heart_notes=["Vanille", "Kakao", "Tonkabohne"], base_notes=["Getrocknete Früchte", "Holz"], sillage="raumfüllend", longevity="sehr lang (über 10 h)", occasions=["Abendveranstaltung", "Date"], seasons=["Winter", "Herbst"], time_of_day="Abend", bottle_size=50, fill_level=90, favorite=1, purchase_price=265, _liquid="cognac", _form="rect", _cap=(140, 90, 50)),
    dict(name="Neroli Portofino", brand="Tom Ford", concentration="Eau de Parfum", year=2011, audience="Unisex", family="Frisch / Zitrisch", top_notes=["Bergamotte", "Zitrone", "Mandarine"], heart_notes=["Neroli", "Orangenblüte"], base_notes=["Amber", "Angelika"], sillage="moderat", longevity="mittel (3–6 h)", occasions=["Urlaub", "Strand"], seasons=["Sommer"], time_of_day="Tag", bottle_size=50, fill_level=40, purchase_price=230, _liquid="blau", _form="rect", _cap=(206, 170, 92)),
    dict(name="Dior Homme Intense", brand="Dior", concentration="Eau de Parfum Intense", year=2011, audience="Herren", family="Pudrig", secondary_family="Holzig", top_notes=["Lavendel"], heart_notes=["Iris", "Ambrette", "Birne"], base_notes=["Vetiver", "Zedernholz"], sillage="moderat", longevity="lang (6–10 h)", occasions=["Formell", "Hochzeit"], seasons=["Winter", "Herbst"], time_of_day="Abend", bottle_size=100, fill_level=65, purchase_price=120, _liquid="grau", _form="tall"),
]

ACCESSORIES = [
    dict(name="Siegelring Silber", brand="Tom Wood", type="Ring", material="Silber", color="Silber", style="klassisch / zeitlos", occasions=["Alltag", "Büro"], condition="sehr gut", purchase_price=240, favorite=1, _shape="ring", _color="silber"),
    dict(name="Wayfarer Sonnenbrille", brand="Ray-Ban", type="Sonnenbrille", material="Acetat", color="Schwarz", style="klassisch / zeitlos", occasions=["Alltag", "Strand / Urlaub"], condition="gut", purchase_price=165, _shape="sunglasses", _color="schwarz"),
    dict(name="Tote Bag Cognac", brand="Bellroy", type="Tote Bag", material="Leder", color="Cognac", style="minimalistisch", occasions=["Büro", "Alltag"], condition="sehr gut", purchase_price=189, _shape="bag", _color="cognac"),
    dict(name="Rucksack Schwarz", brand="Rains", type="Rucksack", material="Polyester", color="Schwarz", style="casual / alltäglich", occasions=["Alltag", "Outdoor"], condition="gut", purchase_price=95, _shape="bag", _color="schwarz", _opts={"kind": "backpack"}),
    dict(name="Kartenetui Navy", brand="Saint Laurent", type="Kartenetui", material="Leder", color="Navy", style="elegant / festlich", occasions=["Business", "Abend"], condition="neu", purchase_price=220, _shape="bag", _color="navy", _opts={"kind": "wallet"}),
    dict(name="Perlenarmband", brand="Miansai", type="Armband", material="Onyx", color="Schwarz", style="casual / alltäglich", occasions=["Alltag", "Party"], condition="gut", purchase_price=85, _shape="bracelet", _color="schwarz"),
    dict(name="Kette mit Anhänger", brand="Tom Wood", type="Halskette", material="Silber", color="Silber", style="minimalistisch", occasions=["Alltag", "Date"], condition="sehr gut", purchase_price=180, _shape="necklace", _color="silber"),
]

OUTFITS = [
    ("Smart im Büro", "Oxford-Hemd, Chino und Loafer – ruhig und gepflegt.", ["Oxford-Hemd hellblau", "Chino Beige", "Penny Loafer Braun", "Gürtel Cognac"], "Junghans max bill", "Terre d'Hermès", None, "Büro", "Frühling", "mild", ["business", "klassisch"], 86),
    ("Date Night Herbst", "Kaschmir in Camel mit dunkler Jeans und Chelsea Boots.", ["Kaschmir-Pullover Camel", "Selvedge Jeans Indigo", "Chelsea Boots Cognac", "Wollmantel Camel"], "Seiko Presage Cocktail Time", "Tobacco Vanille", None, "Date", "Herbst", "kühl", ["warm", "elegant"], 91),
    ("Sonntag entspannt", "Hoodie, Jogger und weiße Sneaker.", ["Hoodie Grau", "Jogginghose Anthrazit", "Sneaker Weiß", "Cap Navy"], "Casio F-91W", "Wood Sage & Sea Salt", None, "Freizeit", "ganzjährig", "", ["bequem"], 74),
    ("Hochzeit im Sommer", "Leinenblazer, weißes Hemd, Loafer.", ["Leinenblazer Beige", "Oxford-Hemd weiß", "Chino Navy", "Penny Loafer Braun", "Krawatte Navy"], "Junghans max bill", "Dior Homme Intense", "Kartenetui Navy", "Hochzeit", "Sommer", "warm", ["festlich"], 88),
    ("Rockiger Abend", "Lederjacke, schwarzer Rolli, schwarze Jeans.", ["Lederjacke Schwarz", "Rollkragen Schwarz", "Jeans Schwarz", "Chelsea Boots Schwarz"], "Tudor Black Bay 58", "Spicebomb Extreme", "Kette mit Anhänger", "Party", "Herbst", "", ["monochrom"], 83),
    ("Urlaub am Meer", "Leinenhemd, Shorts, Sonnenbrille.", ["Leinenhemd Ecru", "Leinenshorts Sand", "Sneaker Weiß"], "Hamilton Khaki Field", "Neroli Portofino", "Wayfarer Sonnenbrille", "Urlaub", "Sommer", "sonnig", ["leicht"], 80),
    ("Wintertag in der Stadt", "Parka über Merino und Chino, Beanie.", ["Parka Olive", "Merino-Pullover Navy", "Chino Olive", "Chelsea Boots Cognac", "Beanie Rost", "Wollschal Bordeaux"], "Hamilton Khaki Field", "Bleu de Chanel", "Rucksack Schwarz", "Alltag", "Winter", "kalt", ["layering"], 78),
]


CARE = {
    "Baumwolle": ({"wash_temp": "40°C", "dry": "Trockner niedrig", "iron": "mittlere Temperatur", "bleach": "nicht bleichen"}, "100% Baumwolle"),
    "Bio-Baumwolle": ({"wash_temp": "30°C", "dry": "lufttrocknen", "iron": "mittlere Temperatur", "special": "auf links waschen"}, "100% Bio-Baumwolle"),
    "Leinen": ({"wash_temp": "40°C", "dry": "lufttrocknen", "iron": "hohe Temperatur", "special": "feucht bügeln"}, "100% Leinen"),
    "Merinowolle": ({"wash_temp": "Handwäsche", "dry": "liegend trocknen", "iron": "niedrige Temperatur", "bleach": "nicht bleichen"}, "100% Merinowolle"),
    "Kaschmir": ({"wash_temp": "Handwäsche", "dry": "liegend trocknen", "dry_clean": "professionelle Reinigung", "special": "nicht wringen"}, "100% Kaschmir"),
    "Wolle": ({"wash_temp": "Handwäsche", "dry": "nicht Trockner", "dry_clean": "chemische Reinigung"}, "80% Wolle, 20% Polyamid"),
    "Denim": ({"wash_temp": "30°C", "dry": "nicht Trockner", "iron": "mittlere Temperatur", "special": "auf links waschen, separat"}, "98% Baumwolle, 2% Elasthan"),
    "Leder": ({"wash_temp": "nicht waschen", "dry_clean": "professionelle Reinigung", "special": "regelmäßig pflegen"}, None),
    "Wildleder": ({"wash_temp": "nicht waschen", "special": "mit Bürste und Imprägnierung pflegen"}, None),
    "Sweat": ({"wash_temp": "30°C", "dry": "Trockner niedrig", "iron": "niedrige Temperatur"}, "80% Baumwolle, 20% Polyester"),
    "Twill": ({"wash_temp": "30°C", "dry": "Trockner niedrig", "iron": "mittlere Temperatur"}, "97% Baumwolle, 3% Elasthan"),
}
ORIGIN = {"COS": "Made in Portugal", "Arket": "Made in Portugal", "Uniqlo": "Made in Vietnam", "Ralph Lauren": "Made in Sri Lanka",
          "Levi's": "Made in Turkey", "Suitsupply": "Made in Italy", "Grenson": "Made in England", "Crockett & Jones": "Made in England",
          "Common Projects": "Made in Italy", "Acne Studios": "Made in Italy"}


def care_details(material: str, brand: str, category: str) -> dict:
    care, composition = CARE.get(material, ({}, None))
    material_details = {"composition": composition or "", "origin": ORIGIN.get(brand, "")}
    if material in ("Leder", "Wildleder"):
        material_details["leather_type"] = "Wildleder" if material == "Wildleder" else "Glattleder"
    if category in ("Sneaker", "Chelsea-Boots", "Loafer", "Laufschuhe"):
        material_details["sole"] = "Ledersohle" if category == "Loafer" else "Gummisohle"
    out = {}
    if care:
        out["care_instructions"] = care
    if any(material_details.values()):
        out["material_details"] = {k: v for k, v in material_details.items() if v}
    return out


def rating(score: int, title: str) -> dict:
    return {
        "score": score,
        "verdict": "Stimmig und gut auf den Anlass abgestimmt." if score >= 80 else "Solide Basis mit etwas Luft nach oben.",
        "strengths": ["Farben harmonieren ruhig miteinander", "Materialien passen zur Jahreszeit"],
        "suggestions": [] if score >= 85 else ["Ein Teil mit etwas Struktur würde dem Look mehr Tiefe geben."],
        "summary": f"„{title}“ wirkt durchdacht. Die Teile spielen gut zusammen und passen zum Anlass.",
    }


def pictures(shape: str, color, seed: int, opts: dict, studio: bool):
    photo = phone_photo(shape, color, seed, **opts)
    ai = studio_shot(shape, color, **opts) if studio else None
    return dict(
        image_data=photo, image_mime="image/jpeg", thumbnail_data=_create_thumbnail(photo),
        ai_image_data=ai, ai_image_mime="image/png", ai_thumbnail_data=_create_thumbnail(ai) if ai else None,
    )


def main():
    Base.metadata.create_all(bind=engine)
    run_migrations(engine)
    db = SessionLocal()
    old = db.query(models.User).filter_by(email=EMAIL).first()
    if old:
        db.delete(old)
        db.commit()
    user = models.User(
        email=EMAIL, name="Alex", password_hash=hash_password(PASSWORD), created_at=ago(400),
        measurements={"height": 182, "weight": 76, "chest": 98, "waist": 82, "hips": 96, "shoulder": 46, "sleeve_length": 64, "neck": 39, "wrist": 17, "inseam": 82},
        sizes={"size_top": "M", "size_bottom": "32/32", "size_shoe": "43", "size_shirt": "40"},
        fit_preference="slim fit", body_type="athletisch",
        style_notes="Mag ruhige Erdtöne, Navy und Creme. Lieber wenige gute Teile als viele. Keine großen Logos.",
    )
    db.add(user)
    db.flush()

    by_name = {}
    for index, (name, cat, color, material, pattern, style, occasion, season, brand, shape, opts, details, fav, qty, studio) in enumerate(CLOTHES):
        item = models.ClothingItem(
            user_id=user.id, name=name, category=cat, color=color, material=material, pattern=pattern, style=style,
            occasion=occasion, season=season, brand=brand, details={**details, **care_details(material, brand, cat)}, favorite=fav, quantity=qty,
            description=f"{name} von {brand}. {material}, {style}.", has_ai_image=studio, created_at=ago(380 - index * 7),
            **pictures(shape, rgb(color), index, opts, studio),
        )
        if name in ("Chelsea Boots Cognac", "Kaschmir-Pullover Camel"):
            for extra in range(2):
                photo = phone_photo(shape, rgb(color), 500 + index * 3 + extra, **opts)
                item.extra_images.append(models.ItemImage(position=extra, image_data=photo, image_mime="image/jpeg", thumbnail_data=_create_thumbnail(photo)))
        db.add(item)
        by_name[name] = item

    watch_by_name = {}
    for index, spec in enumerate(WATCHES):
        dial, strap, bracelet = spec.pop("_dial"), spec.pop("_strap", "schwarz"), spec.pop("_bracelet", False)
        steel = (196, 198, 202) if spec["case_material"] != "Kunststoff" else (40, 40, 42)
        watch = models.Watch(user_id=user.id, created_at=ago(300 - index * 40), purchase_date=ago(320 - index * 40),
                             description=f"{spec['brand']} {spec['model']}.",
                             **spec, **pictures("watch", rgb(dial), 100 + index, {"case": steel, "strap": rgb(strap), "bracelet": bracelet}, index != 3))
        db.add(watch)
        watch_by_name[spec["name"]] = watch

    fragrance_by_name = {}
    for index, spec in enumerate(FRAGRANCES):
        liquid, form, cap_col = spec.pop("_liquid"), spec.pop("_form"), spec.pop("_cap", (30, 30, 32))
        fragrance = models.Fragrance(user_id=user.id, created_at=ago(280 - index * 30), purchase_date=ago(300 - index * 30), opened_at=ago(290 - index * 30),
                                     description=f"{spec['name']} von {spec['brand']}.",
                                     **spec, **pictures("bottle", rgb(liquid), 200 + index, {"form": form, "cap_col": cap_col}, True))
        db.add(fragrance)
        fragrance_by_name[spec["name"]] = fragrance

    accessory_by_name = {}
    for index, spec in enumerate(ACCESSORIES):
        shape, color, opts = spec.pop("_shape"), spec.pop("_color"), spec.pop("_opts", {})
        accessory = models.Accessory(user_id=user.id, created_at=ago(200 - index * 20), purchase_date=ago(220 - index * 20),
                                     description=f"{spec['name']} von {spec['brand']}.",
                                     **spec, **pictures(shape, rgb(color), 300 + index, opts, True))
        db.add(accessory)
        accessory_by_name[spec["name"]] = accessory

    db.flush()
    for index, (title, desc, items, watch, fragrance, accessory, occasion, season, weather, tags, score) in enumerate(OUTFITS):
        db.add(models.SavedOutfit(
            user_id=user.id, title=title, description=desc, item_ids=[by_name[name].id for name in items],
            watch_id=watch_by_name[watch].id if watch else None, fragrance_id=fragrance_by_name[fragrance].id if fragrance else None,
            accessory_id=accessory_by_name[accessory].id if accessory else None,
            occasion=occasion, season=season, weather=weather, tags=tags, ai_rating=rating(score, title) if index % 3 != 2 else None,
            created_at=ago(90 - index * 11), updated_at=ago(90 - index * 11),
        ))
    db.commit()
    print(f"Demo wardrobe ready: {len(CLOTHES)} clothes, {len(WATCHES)} watches, {len(FRAGRANCES)} fragrances, "
          f"{len(ACCESSORIES)} accessories, {len(OUTFITS)} outfits. Login {EMAIL} / {PASSWORD}")


if __name__ == "__main__":
    main()
