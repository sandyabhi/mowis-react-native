export function relatedSensorsToGeoJSON(relatedSensors, selectedSensorId) {
  const features = Object.entries(relatedSensors)
    .map(([id, sensor]) => {
      const longitude = Number(sensor.longitude ?? sensor.lon ?? sensor.lng);
      const latitude = Number(sensor.latitude ?? sensor.lat);

      if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) {
        console.log("Invalid coordinates:", id, sensor);
        return null;
      }

      const sensorId = String(sensor.sensorId ?? sensor.sensor_id ?? id);

      return {
        type: "Feature",
        geometry: {
          type: "Point",
          coordinates: [longitude, latitude],
        },
        properties: {
          ...sensor,
          sensorId,
          siteName: sensor.siteName ?? sensor.site_name ?? sensor.name ?? sensorId,
          longitude,
          latitude,
          isSelectedSensor: sensorId === String(selectedSensorId),
        },
      };
    })
    .filter(Boolean);

  return {
    type: "FeatureCollection",
    features,
  };
}
export function relatedSensorsToGeoJSON2(relatedSensors, selectedSensorId) {
  const features = Object.entries(relatedSensors)
    .map(([id, sensor]) => {
      const longitude = Number(sensor.longitude);
      const latitude = Number(sensor.latitude);

      if (
        !Number.isFinite(longitude) ||
        !Number.isFinite(latitude)
      ) {
        console.log("Invalid coordinates:", id, sensor);
        return null;
      }

      console.log("========================relatedSensorssGeoJSON");

      return {
        type: "Feature",
        geometry: {
          type: "Point",
          coordinates: [longitude, latitude],
        },
        properties: {
          sensorId: String(id),
          siteName: sensor.siteName ?? sensor.name ?? String(id),
          isSelectedSensor: String(id) === String(selectedSensorId),
        },
      };
    })
    .filter(Boolean);

  return {
    type: "FeatureCollection",
    features,
  };
}