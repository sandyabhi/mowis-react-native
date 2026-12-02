import { useEffect, useRef, useState } from "react";

import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import MowisMap from "@/components/map/mowisMap";

import DroughtCalendar from "@/components/drought/DroughtCalendar";
import BottomNavigation from "@/components/map/controls/BottomNavigation";
import CumulativeWeatherControls from "@/components/map/controls/CummulativeWeatherControls";
import CurrentWeatherControls from "@/components/map/controls/CurrentWeatherControls";
import DailyWeatherControls from "@/components/map/controls/DailyWeatherControls";
import SensorSearchBar from "@/components/map/controls/SensorSearchBar";
import TopLeftControls from "@/components/map/controls/TopLeftControls";
import FloodDetailsModal from "@/components/map/modals/FloodDetailsModal";
import RailroadForecastModal from "@/components/map/modals/RailroadForecastModal";
import SensorDetailsModal from "@/components/map/modals/SensorsDetailsModal";

import {
  fetchRelatedSensorData,
  getRelatedSensors,
} from "@/services/relatedSensorService";
import { fetchSensorGeoJSON } from "@/services/sensorGeoJsonService";
import { fetchStreamflowData } from "@/services/streamflowService";
import { relatedSensorsToGeoJSON } from "@/utils/relatedSensorsGeoJson";

import { streamflowToGeoJSON } from "@/utils/streamflowGeoJson";

import { useMap } from "@/components/map/context/MapContext";

import { fetchFloodGeoJSON } from "@/services/floodService";
import { fetchRailroadData } from "@/services/railroadService";
import { Image } from "expo-image";

export default function MapScreen() {
  const [sensorGeoJSON, setSensorGeoJSON] = useState(null);
  const [selectedSensor, setSelectedSensor] = useState(null);

  const [loadingSensors, setLoadingSensors] = useState(true);
  const [sensorError, setSensorError] = useState(null);
  const [sensorBasin, setSensorBasin] = useState(null);
  const [sensorFlowlines, setSensorFlowlines] = useState(null);
  const [loadingWatershed, setLoadingWatershed] = useState(false);
  const [watershedError, setWatershedError] = useState(null);

  const [selectedFlood, setSelectedFlood] = useState(null);

  const [relatedSensorsMap, setRelatedSensorsMap] = useState({});
  const [relatedSensorGeoJSON, setRelatedSensorGeoJSON] = useState(null);
  const [centerOnSensor, setCenterOnSensor] = useState(null);

  const {
    showWeather,
    setWeatherFrame,
    activeLayer,
    weatherFrame,
    weatherType,

    droughtImageNumber,
    setDroughtImageNumber,
    selectedDroughtDate,
    setSelectedDroughtDate,

    floodType,
    setFloodGeoJSON,
    setFloodLoading,
    setFloodError,

    railroadData,
    setRailroadData,
    railroadNetworkGeoJSON,
    setRailroadNetworkGeoJSON,
    railroadLoading,
    setRailroadLoading,
    railroadError,
    setRailroadError,
  } = useMap();

  const [selectedRailroad, setSelectedRailroad] = useState(null);
  useEffect(() => {
    if (activeLayer !== "railroad") {
      return;
    }

    let cancelled = false;

    async function loadRailroad() {
      try {
        setRailroadLoading(true);
        setRailroadError(null);

        const forecastData = await fetchRailroadData();

        if (cancelled) return;

        setRailroadData(forecastData);
        // setRailroadNetworkGeoJSON(networkData);
      } catch (error) {
        if (!cancelled) {
          console.error("Railroad loading error:", error);
          setRailroadError(error.message);
        }
      } finally {
        if (!cancelled) {
          setRailroadLoading(false);
        }
      }
    }

    loadRailroad();

    return () => {
      cancelled = true;
    };
  }, [
    activeLayer,
    setRailroadData,
    setRailroadNetworkGeoJSON,
    setRailroadLoading,
    setRailroadError,
  ]);

  function handleRailroadPress(railroad) {
    console.log("========== RAILROAD SELECTED ==========");
    console.log("Selected railroad:", railroad);

    setSelectedRailroad(railroad);
  }

  useEffect(() => {
    if (activeLayer !== "flood") {
      return;
    }

    let cancelled = false;

    async function loadFlood() {
      try {
        setFloodLoading(true);
        setFloodError(null);

        const geoJSON = await fetchFloodGeoJSON(floodType);

        if (cancelled) {
          return;
        }

        setFloodGeoJSON(geoJSON);
      } catch (error) {
        if (!cancelled) {
          console.error("Flood data error:", error);
          setFloodError(error.message);
        }
      } finally {
        if (!cancelled) {
          setFloodLoading(false);
        }
      }
    }

    loadFlood();

    return () => {
      cancelled = true;
    };
  }, [activeLayer, floodType, setFloodGeoJSON, setFloodLoading, setFloodError]);

  // function handleFloodPress(event) {
  //   console.log("FLOOD LAYER PRESSED:", event);

  //   const features = event?.nativeEvent?.features;

  //   if (!features?.length) {
  //     console.log("No flood feature");
  //     return;
  //   }

  //   console.log("Selected flood:", features[0]);

  //   setSelectedFlood(features[0]);
  // }

  // function handleFloodPress(feature) {
  //   console.log("FLOOD LAYER PRESSED:", feature);

  //   if (!feature) {
  //     console.log("No flood feature");
  //     return;
  //   }

  //   console.log("Selected flood:", feature);

  //   setSelectedFlood(feature);
  // }

  function handleFloodPress(feature) {
    console.log("FLOOD LAYER PRESSED:", feature);

    if (!feature) {
      console.log("No flood polygon pressed");
      return;
    }

    if (feature.type !== "Feature") {
      console.log("Pressed item is not a flood feature");
      return;
    }

    setSelectedFlood(feature);
  }

  const [streamflowMeasurements, setStreamflowMeasurements] = useState({});

  useEffect(() => {
    let cancelled = false;

    async function loadSensors() {
      try {
        setLoadingSensors(true);

        const data = await fetchStreamflowData();

        if (!cancelled) {
          setStreamflowMeasurements(data);
        }

        const geoJSON = streamflowToGeoJSON(data);

        if (!cancelled) {
          setSensorGeoJSON(geoJSON);

          console.log("Sensors:", geoJSON.features.length);
        }
      } catch (error) {
        console.error("Sensor loading error:", error);

        if (!cancelled) {
          setSensorError(error.message);
        }
      } finally {
        if (!cancelled) {
          setLoadingSensors(false);
        }
      }
    }

    loadSensors();

    return () => {
      cancelled = true;
    };
  }, []);

  // useEffect(() => {
  //   let cancelled = false;

  //   async function loadSensors() {
  //     try {
  //       setLoadingSensors(true);

  //       const data = await fetchStreamflowData();

  //       const geoJSON = streamflowToGeoJSON(data);

  //       if (!cancelled) {
  //         setSensorGeoJSON(geoJSON);

  //         console.log("Sensors:", geoJSON.features.length);
  //       }
  //     } catch (error) {
  //       console.error("Sensor loading error:", error);

  //       if (!cancelled) {
  //         setSensorError(error.message);
  //       }
  //     } finally {
  //       if (!cancelled) {
  //         setLoadingSensors(false);
  //       }
  //     }
  //   }

  //   loadSensors();

  //   return () => {
  //     cancelled = true;
  //   };
  // }, []);

  // // Weather animation
  // useEffect(() => {
  //   if (!showWeather) {
  //     return;
  //   }

  //   const interval = setInterval(() => {
  //     setWeatherFrame((current) => {
  //       return current >= 72 ? 1 : current + 1;
  //     });
  //   }, 200);

  //   return () => clearInterval(interval);
  // }, [showWeather, setWeatherFrame]);

  // function handleSensorPress(event) {
  //   const features = event?.nativeEvent?.features;

  //   if (!features?.length) {
  //     return;
  //   }

  //   setSelectedSensor(features[0].properties);
  // }

  function handleSensorPress(eventOrFeature) {
    const feature =
      eventOrFeature?.nativeEvent?.features?.[0] ??
      eventOrFeature?.features?.[0] ??
      eventOrFeature;

    if (feature?.type !== "Feature" || !feature.properties) {
      console.log("Unexpected sensor press payload:", eventOrFeature);
      return;
    }

    selectSensor(feature);
  }

  // function handleSensorPress(event) {
  //   const features = event?.nativeEvent?.features;

  //   if (!features?.length) {
  //     return;
  //   }

  //   selectSensor(features[0]);
  // }

  // function handleSensorPress(event) {
  //   const features = event?.nativeEvent?.features;

  //   if (!features?.length) {
  //     return;
  //   }

  //   const sensor = features[0].properties;
  //   const sensorId = String(sensor.sensorId);

  //   // Find the corresponding measurement record
  //   const measurementRecord = streamflowMeasurements?.[sensorId];

  //   console.log(
  //     "%c========== SELECTED SENSOR MEASUREMENTS ==========",
  //     "background: purple; color: white; padding: 5px;",
  //   );

  //   console.log("Sensor ID:", sensorId);
  //   console.log("Measurement record exists:", !!measurementRecord);

  //   console.log(
  //     "Gauge readings:",
  //     measurementRecord?.measurements?.gh?.length ?? 0,
  //   );

  //   console.log(
  //     "Gauge timestamps:",
  //     measurementRecord?.measurements?.tsp?.length ?? 0,
  //   );

  //   console.log(
  //     "Streamflow readings:",
  //     measurementRecord?.measurements?.sf?.length ?? 0,
  //   );

  //   // Combine map properties with measurement data
  //   const completeSensor = {
  //     ...sensor,
  //     measurements: measurementRecord?.measurements ?? {},
  //     flood_levels: measurementRecord?.flood_levels ?? {},
  //     L_id: measurementRecord?.L_id ?? null,
  //   };

  //   setSelectedSensor(completeSensor);
  // }

  const [allSitesMap, setAllSitesMap] = useState({});
  const [searchSensors, setSearchSensors] = useState([]);

  useEffect(() => {
    let cancelled = false;

    async function loadSearchSensors() {
      try {
        // const { allSitesMap } = await fetchRelatedSensorData();
        const { allSitesMap, relatedSensorsMap } =
          await fetchRelatedSensorData();

        if (cancelled) return;

        setRelatedSensorsMap(relatedSensorsMap ?? {});

        setAllSitesMap(allSitesMap ?? {});

        const features = Object.entries(allSitesMap ?? {})
          .map(([key, sensor]) => {
            const sensorId = String(
              sensor?.sensor_id ??
                sensor?.sensorId ??
                sensor?.site_id ??
                sensor?.siteId ??
                sensor?.id ??
                key,
            );

            const latitude = Number(sensor?.latitude ?? sensor?.lat);

            const longitude = Number(
              sensor?.longitude ?? sensor?.lon ?? sensor?.lng,
            );

            const siteName = String(
              sensor?.site_name ??
                sensor?.siteName ??
                sensor?.name ??
                `Sensor ${sensorId}`,
            );

            return {
              type: "Feature",
              geometry: {
                type: "Point",
                coordinates: [longitude, latitude],
              },
              properties: {
                ...sensor,
                sensorId,
                siteName,
                latitude,
                longitude,
              },
            };
          })
          .filter((feature) => {
            const [longitude, latitude] = feature.geometry.coordinates;

            return (
              Number.isFinite(longitude) &&
              Number.isFinite(latitude) &&
              longitude >= -180 &&
              longitude <= 180 &&
              latitude >= -90 &&
              latitude <= 90
            );
          });

        setSearchSensors(features);

        console.log("Searchable ALLsensor_sites features:", features.length);
      } catch (error) {
        console.error("Failed to load ALLsensor_sites.json:", error);
      }
    }

    loadSearchSensors();

    return () => {
      cancelled = true;
    };
  }, []);

  const streamflowFeatureMap = Object.fromEntries(
    (sensorGeoJSON?.features ?? []).map((feature) => [
      String(feature.properties?.sensorId),
      feature,
    ]),
  );

  async function selectSensor(feature) {
    const requestId = ++watershedRequestId.current;

    if (!feature?.properties) {
      return;
    }

    const sensor = feature.properties;
    const sensorId = String(sensor.sensorId ?? "");

    if (!sensorId) {
      console.warn("Selected sensor has no sensorId");
      return;
    }

    // Open the sensor details with its measurement data.
    const measurementRecord = streamflowMeasurements?.[sensorId];

    const completeSensor = {
      ...sensor,
      measurements:
        measurementRecord?.measurements ?? sensor.measurements ?? {},
      flood_levels:
        measurementRecord?.flood_levels ?? sensor.flood_levels ?? {},
      L_id: measurementRecord?.L_id ?? sensor.L_id ?? null,
    };

    setSelectedSensor(completeSensor);

    // Clear the previous sensor's watershed immediately.
    setSensorBasin(null);
    setSensorFlowlines(null);
    setWatershedError(null);
    setLoadingWatershed(true);

    try {
      const { basin, flowlines } = await fetchSensorGeoJSON(sensorId);

      // Ignore results from an older selection.
      if (requestId !== watershedRequestId.current) {
        return;
      }

      setSensorBasin(basin);
      setSensorFlowlines(flowlines);
    } catch (error) {
      if (requestId !== watershedRequestId.current) {
        return;
      }

      console.error(`Failed to load watershed for sensor ${sensorId}:`, error);

      setWatershedError(error.message);
    } finally {
      if (requestId === watershedRequestId.current) {
        setLoadingWatershed(false);
      }
    }
  }

  const watershedRequestId = useRef(0);

  const clearSelectedSensor = () => {
    watershedRequestId.current += 1;

    setSelectedSensor(null);
    setSensorBasin(null);
    setSensorFlowlines(null);
    setRelatedSensorGeoJSON(null);
    setWatershedError(null);
    setLoadingWatershed(false);
  };

  useEffect(() => {
    if (activeLayer !== "streams") {
      clearSelectedSensor();
    }
  }, [activeLayer]);

  return (
    <View style={styles.container}>
      <MowisMap
        sensorGeoJSON={
          relatedSensorGeoJSON
            ? { type: "FeatureCollection", features: [] }
            : sensorGeoJSON
        }
        relatedSensorGeoJSON={relatedSensorGeoJSON}
        onSensorPress={handleSensorPress}
        onFloodPress={handleFloodPress}
        onRailroadPress={handleRailroadPress}
        onCenterOnSensorReady={setCenterOnSensor}
        sensorBasin={sensorBasin}
        sensorFlowlines={sensorFlowlines}
      />

      {/* <MowisMap
        sensorGeoJSON={
          relatedSensorGeoJSON
            ? { type: "FeatureCollection", features: [] }
            : sensorGeoJSON
        }
        relatedSensorGeoJSON={relatedSensorGeoJSON}
        onSensorPress={handleSensorPress}
        onFloodPress={handleFloodPress}
        onRailroadPress={handleRailroadPress}
        onCenterOnSensorReady={setCenterOnSensor}
      /> */}

      <TopLeftControls />

      {activeLayer === "streams" && (
        <SensorSearchBar
          sensors={searchSensors}
          onSearch={() => {}}
          onClear={() => {
            setRelatedSensorGeoJSON(null);
            setSelectedSensor(null);

            clearSelectedSensor();
          }}
          onSelect={(feature) => {
            const sensorId = String(feature.properties?.sensorId ?? "");

            if (!sensorId) {
              return;
            }

            const streamflowFeature = streamflowFeatureMap[sensorId];

            const selectedFeature = streamflowFeature
              ? {
                  ...streamflowFeature,
                  properties: {
                    ...feature.properties,
                    ...streamflowFeature.properties,
                  },
                }
              : feature;

            centerOnSensor?.(selectedFeature);

            // Load watershed and select the sensor.
            selectSensor(selectedFeature);

            // Keep your existing related-sensor functionality.
            const relatedSensors = getRelatedSensors(
              sensorId,
              allSitesMap,
              relatedSensorsMap,
              streamflowMeasurements,
            );

            // const relatedGeoJSON = relatedSensorsToGeoJSON(relatedSensors);
            const relatedGeoJSON = relatedSensorsToGeoJSON(
              relatedSensors,
              sensorId,
            );

            setRelatedSensorGeoJSON(relatedGeoJSON);

            console.log(
              relatedSensors,
              "===========------------------------------============",
            );
          }}
        />
      )}

      {activeLayer === "weather" && weatherType === "Current" && (
        <Image
          source={require("../../assets/img/RainfallScale.png")}
          style={styles.rainfallScale}
          contentFit="fill"
          pointerEvents="none"
        />
      )}

      {activeLayer === "weather" &&
        (weatherType === "Daily" || weatherType === "Cumulative") && (
          <Image
            source={require("../../assets/img/RainfallScale_DC.png")}
            style={styles.rainfallScale}
            contentFit="fill"
            pointerEvents="none"
          />
        )}

      {activeLayer === "drought" && (
        <Image
          source={require("../../assets/img/DroughtScale.png")}
          style={styles.rainfallScale}
          contentFit="fill"
          pointerEvents="none"
        />
      )}

      {activeLayer === "weather" && weatherType === "Current" && (
        <CurrentWeatherControls />
      )}

      {activeLayer === "weather" && weatherType === "Daily" && (
        <DailyWeatherControls />
      )}

      {activeLayer === "weather" && weatherType === "Cumulative" && (
        <CumulativeWeatherControls />
      )}

      <DroughtCalendar
        visible={activeLayer === "drought"}
        selectedDate={selectedDroughtDate}
        onSelectDate={(date, imageNumber) => {
          setSelectedDroughtDate(date);
          setDroughtImageNumber(imageNumber);
        }}
        onClose={() => {
          setActiveLayer("weather");
        }}
      />

      {/* <TopRightControls /> */}

      {loadingSensors && (
        <View style={styles.loading}>
          <ActivityIndicator />

          <Text style={styles.loadingText}>Loading sensors...</Text>
        </View>
      )}

      {sensorError && (
        <View style={styles.error}>
          <Text>Failed to load sensors</Text>

          <Text>{sensorError}</Text>
        </View>
      )}

      <SensorDetailsModal
        sensor={selectedSensor}
        onClose={() => setSelectedSensor(null)}
      />

      <FloodDetailsModal
        flood={selectedFlood}
        onClose={() => setSelectedFlood(null)}
      />

      <RailroadForecastModal
        visible={selectedRailroad !== null}
        railroad={selectedRailroad}
        onClose={() => setSelectedRailroad(null)}
      />

      <BottomNavigation />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  rainfallScale: {
    position: "absolute",
    top: 57,
    right: 12,
    width: "80%",
    height: 40,
    zIndex: 10,
  },

  loading: {
    position: "absolute",
    top: 55,
    left: 12,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "white",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    elevation: 4,
  },

  loadingText: {
    marginLeft: 8,
  },

  error: {
    position: "absolute",
    bottom: 90,
    left: 12,
    right: 12,
    backgroundColor: "#ffeeee",
    padding: 12,
    borderRadius: 8,
  },
});
