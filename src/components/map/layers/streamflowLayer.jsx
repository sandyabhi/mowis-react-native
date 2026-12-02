import * as MapLibreGL from "@maplibre/maplibre-react-native";

export default function StreamflowLayer({
  geoJSON,
  onSensorPress,
  idPrefix = "streamflow",
  related = false,
}) {
  if (!geoJSON?.features?.length) {
    console.log(`${idPrefix}: No features to render`);
    return null;
  }

  console.log(
    `${idPrefix}: Icon values`,
    geoJSON.features.slice(0, 10).map((feature) => ({
      sensorId: feature.properties?.sensorId,
      Icon: feature.properties?.Icon,
    })),
  );

  return (
    <MapLibreGL.GeoJSONSource
      id={`${idPrefix}-source`}
      data={geoJSON}
      onPress={onSensorPress}
      hitbox={{
        top: 15,
        right: 15,
        bottom: 15,
        left: 15,
      }}
    >
      <MapLibreGL.Layer
        id={`${idPrefix}-icons`}
        type="symbol"
        layout={{
          "icon-image": [
            "match",
            ["get", "Icon"],
            1,
            "flow",
            2,
            "stage",
            3,
            "flow",
            4,
            "stage",
            5,
            "mohic",
            "stage",
          ],
          "icon-size": related ? 1.2 : 1,
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        }}
      />
      {/* <MapLibreGL.Layer
        id={`${idPrefix}-layer`}
        type="circle"
        paint={{
          "circle-radius": related ? 9 : 6,

          "circle-color": [
            "match",
            ["get", "Icon"],
            1,
            "#21b1f3",
            2,
            "#1c1101",
            3,
            "#21b1f3",
            4,
            "#1c1101",
            5,
            "#ffeb3b",
            "#21b1f3",
          ],

          "circle-stroke-color": related ? "#ffffff" : "#111111",
          "circle-stroke-width": related ? 2 : 1,
          "circle-opacity": 0.95,
        }} */}
      {/* /> */}
    </MapLibreGL.GeoJSONSource>
  );
}
