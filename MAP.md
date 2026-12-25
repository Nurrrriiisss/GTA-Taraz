# Taraz Explorer map

The base map keeps the connected streets, bridge decks, railway service, river, traffic, everyday storefronts and the activities used by the simulation. The friends arrive on Platform 1 at Taraz Railway Station. Mission checkpoints and token locations use the same street network as the GPS. Open the city guide with M and click a street to plan a route.

The playable city is a stylized interpretation. The animated Astana departure is an illustrated introduction. It is separate from the drivable Taraz map.

## Map data and regeneration

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived geographic database in src/game/city.json and src/game/places.ts is provided under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). This applies to the database. Original project code and assets retain their existing terms.

The included data was generated from an Overpass JSON extract dated 2026-12-21 04:39 UTC. The query is in scripts/taraz.overpassql. Save an Overpass JSON response with geometry as taraz.json outside the repository. To regenerate with Python 3.12, run the following.

```sh
python -m pip install shapely==2.2.0 networkx==3.7
python scripts/import_city.py ../taraz.json
npm test
```

The importer projects coordinates into the station reference frame, preserves street junctions, clips roads, selects the connected component, fits buildings and calculates traffic and race circuits. The river, rail alignment, station staging and bridge IDs are curated in the importer. New source data may change those IDs or require new placement adjustments. Review changes before replacing the shipped map.

The venue list in src/game/places.ts is curated separately from the road importer. Each row records an OSM feature ID, a street-facing building lot and a facade pose. The delta field measures the approximate offset from the mapped point in game units. Some entrances have moved up to about 40 metres to face a usable sidewalk. Listings can change, and the game does not verify current opening status or real-world prices. Check the storefront tests after replacing the map data.



## Landmarks

`src/game/landmarks.ts` holds position, rotation, collision boxes, forecourt and entrance of each site. `src/game/landmarkMeshes.ts` builds the models with the small kit in `src/game/masonry.ts`. Lots that overlap a landmark are left out automatically.

| Site | Position | Shape |
| --- | --- | --- |
| MART | OSM way 458098406 | Full mapped footprint, front from photos. Shop names are invented |
| Достық үйі | OSM way 477133033 | Star plan from the map, about 25% larger so the hall can be walked |
| Railway station | Station frame of the game | Front from photos, open passage kept for the arrival scene |
| Karakhan, Dauitbek | OSM ways 230562372, 230562371 | Karakhan from photos. Dauitbek and the facing of both are approximate |
| Central Stadium | OSM way 218696466 | Outline from the map, seats from a photo. The south gate was added for play |
| Dormition Cathedral | OSM way 211869638 | Domes and bell tower from a photo, nave simplified |
| Hibatulla Tarazi Mosque | OSM way 204515268, Yandex Maps | Front from photos |
| Aulie-Ata Mosque | OSM way 532746590 | Position exact. Look is based on a photo labelled only “Taraz Mosque” |
| Abdykadyr Mosque | OSM node | Gate from a photo, prayer hall approximate |
| Tekturmas | OSM way 211869629 | From a photo. The ground is flat in the game, so there is no hill |
| Akimat, Baidibek Batyr, Drama Theatre | Read from Yandex Maps and OSM lots | Fronts from photos |
| Kone Taraz arches | Inside OSM way 450764679 | From photos. The exact spot in the park is approximate |

Parks: Rysqulbekov and Ancient Taraz follow OSM outlines. Karakhan park, Victory Park and Dostyk Square were traced by eye from Yandex Maps.

Photo references: Wikimedia Commons (station, mausoleums, mosques, theatre, city hall, stadium, cathedral, Tekturmas) and press photos of MART and Достық үйі. No photo or logo file is included in the game.

## Walk-in venues

`src/game/interiors.ts` defines each street entrance, floor plan, activity point and collision footprint. Local +Z faces the street. `src/game/interiorMeshes.ts` builds the furnishings, signs and façade. Replace the relevant lot in the render and collision passes together. Discovery Coffee reuses its existing lot and still accepts orders at the original storefront.

The four spaces use original geometry. Distances, furnishings and layout were adjusted for the third-person camera and foot traffic. They do not describe actual floor plans. Reference material included the following.

- [MART project gallery](https://www.yapikatalogu.com/en/projects/shopping-malls-taraz-mart-alisveris-merkezi_1163) for the atrium, long ceiling lights and upper gallery.
- [IT Lyceum](https://taraz-it.edu.kz/) and [the city listing](https://yandex.kz/maps/ru/org/it_litsey_internat/6339707735/) for the school’s identity and exterior. The robotics exhibit is fictional.
- [Kazinform’s description of Достық үйі](https://www.inform.kz/ru/prezidentu-rk-prezentovali-novoe-zdanie-doma-druzhby-v-taraze_a3066141) for the roof and assembly hall. The playable auditorium is on street level for accessibility.
- Discovery Coffee uses the game’s original shop data and an invented interior.

`walkingLeg` in `src/game/navigation.ts` appends a dotted pedestrian path to guide destinations without routing cars or patrols off-road. Recheck the six surveyed turns if the city data changes. Run `npm test` after changing a lot or moving a doorway. The interior tests sample every guide approach, check connectivity, and simulate entering, interacting and leaving.
