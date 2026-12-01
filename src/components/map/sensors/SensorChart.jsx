import { useMemo, useState } from "react"; 
 
import { ScrollView, StyleSheet, Text, View } from "react-native";

import {
  Area,
  CartesianChart,
  Line,
  useChartTransformState,
} from "victory-native";

const CHART_HEIGHT = 400;

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2;
const ZOOM_STEP = 0.25;

const BASE_SPACING = 2;
const MAX_CHART_WIDTH = 5000;
const MAX_RENDER_POINTS = 150;

function toNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function getTimestamp(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  if (typeof value === "number") {
    return Number.isFinite(value)
      ? value < 1e12
        ? value * 1000
        : value
      : null;
  }

  const timestamp = new Date(String(value).replace(" ", "T")).getTime();

  return Number.isFinite(timestamp) ? timestamp : null;
}

function buildValueMap(values, timestamps) {
  const map = new Map();

  if (!Array.isArray(values) || !Array.isArray(timestamps)) {
    return map;
  }

  values.forEach((value, index) => {
    const timestamp = getTimestamp(timestamps[index]);
    const number = toNumber(value);

    if (timestamp !== null && number !== null) {
      map.set(timestamp, number);
    }
  });

  return map;
}

function downsampleData(data, maxPoints = MAX_RENDER_POINTS) {
  if (data.length <= maxPoints) {
    return data;
  }

  const result = [];
  const lastIndex = data.length - 1;
  const step = lastIndex / (maxPoints - 1);

  for (let i = 0; i < maxPoints; i++) {
    result.push(data[Math.round(i * step)]);
  }

  return result;
}

// function formatDate(timestamp) {
//   return new Date(timestamp).toLocaleDateString("en-US", {
//     month: "short",
//     day: "numeric",
//   });
// }

function getYAxisScale(data, tickCount = 5) {
  const values = data.flatMap((point) =>
    [point.observed, point.forecast].filter(
      (value) => value !== null && Number.isFinite(value),
    ),
  );

  if (values.length === 0) {
    return { min: 0, max: 1, ticks: [1, 0.75, 0.5, 0.25, 0] };
  }

  let min = Math.min(...values);
  let max = Math.max(...values);

  if (min === max) {
    max = min + 1;
  }

  const rawStep = (max - min) / tickCount;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;

  const niceStep =
    (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) *
    magnitude;

  min = Math.floor(min / niceStep) * niceStep;
  max = Math.ceil(max / niceStep) * niceStep;

  const ticks = [];

  for (let value = min; value <= max + niceStep * 0.001; value += niceStep) {
    ticks.push(Number(value.toPrecision(12)));
  }

  return {
    min,
    max,
    ticks: ticks.reverse(),
  };
}

function getXAxisTicks(data, chartWidth) {
  if (!data.length) return [];

  const minTime = data[0].time;
  const maxTime = data[data.length - 1].time;

  if (minTime === maxTime) {
    return [{ time: minTime, position: 0 }];
  }

  const tickCount = Math.max(2, Math.floor(chartWidth / 100));
  const ticks = [];

  for (let i = 0; i < tickCount; i++) {
    const time =
      minTime + ((maxTime - minTime) * i) / (tickCount - 1);

    ticks.push({
      time,
      position: ((time - minTime) / (maxTime - minTime)) * chartWidth,
    });
  }

  return ticks;
}

function formatDate(timestamp) {
  return new Date(timestamp).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export default function SensorChart({
  title = "Streamflow",
  values = [],
  timestamps = [],
  forecastValues = [],
  forecastTimestamps = [],
  yAxisLabel = "",
  chartWidth = 300,
}) {

    const { state: transformState } = useChartTransformState();


  const [zoomLevel, setZoomLevel] = useState(1);

  const chartData = useMemo(() => {
    const observedMap = buildValueMap(values, timestamps);
    const forecastMap = buildValueMap(forecastValues, forecastTimestamps);

    // Create one shared timeline for both series.
    const timeline = [
      ...new Set([...observedMap.keys(), ...forecastMap.keys()]),
    ].sort((a, b) => a - b);

    // Preserve every timestamp and every valid data point.
    return timeline.map((timestamp) => ({
      time: timestamp,
      observed: observedMap.has(timestamp) ? observedMap.get(timestamp) : null,
      forecast: forecastMap.has(timestamp) ? forecastMap.get(timestamp) : null,
    }));
  }, [values, timestamps, forecastValues, forecastTimestamps]);

  const hasObserved = chartData.some((point) => point.observed !== null);

  const hasForecast = chartData.some((point) => point.forecast !== null);

  const yScale = useMemo(() => getYAxisScale(chartData, 5), [chartData]);

  if (!hasObserved && !hasForecast) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>No data available</Text>
      </View>
    );
  }

  const spacing = Math.max(2, BASE_SPACING * zoomLevel);

  const desiredWidth = chartData.length * spacing + 50;

  const calculatedWidth = Math.min(
    Math.max(chartWidth - 50, desiredWidth),
    MAX_CHART_WIDTH,
  );

  const zoomIn = () => {
    setZoomLevel((previous) =>
      Math.min(Number((previous + ZOOM_STEP).toFixed(2)), MAX_ZOOM),
    );
  };

  const zoomOut = () => {
    setZoomLevel((previous) =>
      Math.max(Number((previous - ZOOM_STEP).toFixed(2)), MIN_ZOOM),
    );
  };


  const xAxisTicks = useMemo(
  () => getXAxisTicks(chartData, calculatedWidth),
  [chartData, calculatedWidth],
);

  return (
    <View style={{ flexDirection: "row" }}>
      {/* Fixed Y-axis */}
      <View style={{ flexDirection: "row", width: 65 }}>
        {/* Y-axis title */}
        {!!yAxisLabel && (
          <View
            style={{
              width: 20,
              height: CHART_HEIGHT,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <Text
              style={[
                styles.axisText,
                {
                  transform: [{ rotate: "-90deg" }],
                  width: CHART_HEIGHT,
                  textAlign: "center",
                },
              ]}
            >
              {yAxisLabel}
            </Text>
          </View>
        )}

        {/* Actual Y-axis values */}
        <View
          style={{
            flex: 1,
            height: CHART_HEIGHT,
            justifyContent: "space-between",
            alignItems: "flex-end",
            paddingTop: 10,
            paddingBottom: 10,
            paddingRight: 5,
          }}
        >
          {yScale.ticks.map((value, index) => (
            <Text key={index} style={styles.axisText}>
              {Number(value.toFixed(4)).toString()}
            </Text>
          ))}
        </View>
      </View>

      {/* Scrollable chart */}
      {/* Scrollable chart and X-axis labels */}
<ScrollView
  horizontal
  nestedScrollEnabled
  showsHorizontalScrollIndicator
>
  <View style={{ width: calculatedWidth }}>
    {/* Chart */}
    <View
      style={{
        width: calculatedWidth,
        height: CHART_HEIGHT,
      }}
    >
      <CartesianChart
  data={chartData}
  xKey="time"
  yKeys={["observed", "forecast"]}
  domain={{ y: [yScale.min, yScale.max] }}
  transformState={transformState}
  transformConfig={{
    pan: {
      enabled: false,
    },
    pinch: {
      enabled: true,
      dimensions: "x",
    },
  }}
  padding={{
    top: 10,
    bottom: 0,
    left: 0,
    right: 0,
  }}
>
        {({ points, chartBounds }) => (
          <>
            {hasObserved && (
              <Area
                points={points.observed}
                y0={chartBounds.bottom}
                color="#7C3AED"
                opacity={0.2}
                connectMissingData={false}
              />
            )}

            {hasForecast && (
              <Area
                points={points.forecast}
                y0={chartBounds.bottom}
                color="#2563EB"
                opacity={0.2}
                connectMissingData={false}
              />
            )}

            {hasObserved && (
              <Line
                points={points.observed}
                color="#7C3AED"
                strokeWidth={1}
                connectMissingData={false}
              />
            )}

            {hasForecast && (
              <Line
                points={points.forecast}
                color="#2563EB"
                strokeWidth={1}
                connectMissingData={false}
              />
            )}
          </>
        )}
      </CartesianChart>
    </View>

    {/* X-axis dates */}
    <View
      style={{
        height: 30,
        width: calculatedWidth,
        position: "relative",
      }}
    >
      {xAxisTicks.map((tick, index) => (
        <Text
          key={index}
          style={{
            position: "absolute",
            left: Math.max(
              0,
              Math.min(tick.position - 35, calculatedWidth - 70),
            ),
            width: 70,
            textAlign: "center",
            fontSize: 11,
            color: "#666666",
          }}
        >
          {formatDate(tick.time)}
        </Text>
      ))}
    </View>
  </View>
</ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: 10,
  },

  titleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },

  title: {
    fontSize: 16,
    fontWeight: "600",
    color: "#222222",
  },

  subtitle: {
    fontSize: 11,
    color: "#777777",
    marginTop: 3,
  },

  axisText: {
    fontSize: 10,
    color: "#666666",
  },

  zoomControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },

  zoomButton: {
    width: 30,
    height: 30,
    borderRadius: 6,
    backgroundColor: "#EEEEEE",
    alignItems: "center",
    justifyContent: "center",
  },

  zoomButtonText: {
    fontSize: 20,
    color: "#333333",
  },

  zoomLevelButton: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },

  zoomLevelText: {
    fontSize: 12,
    color: "#555555",
  },

  legend: {
    flexDirection: "row",
    gap: 18,
    marginBottom: 10,
  },

  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },

  legendLine: {
    width: 20,
    height: 3,
    borderRadius: 2,
  },

  legendText: {
    fontSize: 12,
    color: "#555555",
  },

  empty: {
    height: CHART_HEIGHT,
    justifyContent: "center",
    alignItems: "center",
  },

  emptyText: {
    color: "#888888",
  },
});

// import { useMemo, useState } from "react";
// import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
// import { LineChart } from "react-native-gifted-charts";

// const CHART_HEIGHT = 350;

// /*
//  * Zoom settings
//  */
// const MIN_ZOOM = 0.25;
// const MAX_ZOOM = 2;
// const ZOOM_STEP = 0.25;

// /*
//  * Keep points close together.
//  * Increasing zoom increases spacing.
//  */
// const BASE_SPACING = 15;

// /*
//  * Prevent Android from creating an excessively large SVG bitmap.
//  */
// const MAX_CHART_WIDTH = 5000;

// /*
//  * Maximum number of points rendered by the chart.
//  */
// const MAX_RENDER_POINTS = 150;

// /*
//  * Reduce the number of points for better performance while
//  * preserving the first and last points.
//  */
// function downsampleData(data, maxPoints = MAX_RENDER_POINTS) {
//   if (!Array.isArray(data) || data.length <= maxPoints) {
//     return data;
//   }

//   const result = [];
//   const lastIndex = data.length - 1;
//   const step = lastIndex / (maxPoints - 1);

//   for (let i = 0; i < maxPoints; i++) {
//     const index = Math.round(i * step);
//     result.push(data[index]);
//   }

//   return result;
// }

// function downsampleTimeline(observed, forecast, maxPoints = MAX_RENDER_POINTS) {
//   if (observed.length <= maxPoints) {
//     return {
//       observed,
//       forecast,
//     };
//   }

//   const sampledObserved = [];
//   const sampledForecast = [];

//   const lastIndex = observed.length - 1;
//   const step = lastIndex / (maxPoints - 1);

//   for (let i = 0; i < maxPoints; i++) {
//     const index = Math.round(i * step);

//     sampledObserved.push(observed[index]);
//     sampledForecast.push(forecast[index]);
//   }

//   return {
//     observed: sampledObserved,
//     forecast: sampledForecast,
//   };
// }

// /*
//  * Show only the first and last date on the X-axis.
//  */
// function addStartEndLabels(data) {
//   if (!Array.isArray(data) || data.length === 0) {
//     return [];
//   }

//   const lastIndex = data.length - 1;

//   return data.map((point, index) => ({
//     ...point,
//     label: index === 0 || index === lastIndex ? formatDate(point.date) : "",
//   }));
// }

// function addDateLabels(data, maxLabels = 6) {
//   if (!Array.isArray(data) || data.length === 0) {
//     return [];
//   }

//   const lastIndex = data.length - 1;

//   // Show approximately 6 dates across the chart.
//   const labelEvery =
//     data.length <= maxLabels ? 1 : Math.ceil(lastIndex / (maxLabels - 1));

//   return data.map((point, index) => {
//     const shouldShowLabel =
//       index === 0 || index === lastIndex || index % labelEvery === 0;

//     return {
//       ...point,
//       label: shouldShowLabel ? formatDate(point.date) : "",
//     };
//   });
// }

// function toNumber(value) {
//   if (value === null || value === undefined || value === "") {
//     return null;
//   }

//   const number = Number(value);

//   return Number.isFinite(number) ? number : null;
// }

// function getTimestamp(value) {
//   if (!value) return null;

//   const timestamp = new Date(String(value).replace(" ", "T")).getTime();

//   return Number.isFinite(timestamp) ? timestamp : null;
// }

// // function formatDate(timestamp) {
// //   if (!timestamp) return "";

// //   return new Date(timestamp).toLocaleDateString("en-US", {
// //     month: "2-digit",
// //     day: "2-digit",
// //   });
// // }

// function formatDate(timestamp) {
//   if (!timestamp) return "";

//   return new Date(timestamp).toLocaleDateString("en-US", {
//     month: "short",
//     day: "numeric",
//   });
// }

// function buildValueMap(values, timestamps) {
//   const map = new Map();

//   if (!Array.isArray(values) || !Array.isArray(timestamps)) {
//     return map;
//   }

//   values.forEach((value, index) => {
//     const timestamp = getTimestamp(timestamps[index]);
//     const number = toNumber(value);

//     if (timestamp !== null && number !== null) {
//       map.set(timestamp, number);
//     }
//   });

//   return map;
// }

// export default function SensorChart({
//   title,
//   values = [],
//   timestamps = [],
//   forecastValues = [],
//   forecastTimestamps = [],
//   yAxisLabel = "",
//   chartWidth = 300,
// }) {
//   const [zoomLevel, setZoomLevel] = useState(1);

//   const { observedData, forecastData, maxValue } = useMemo(() => {
//     const observedMap = buildValueMap(values, timestamps);
//     const forecastMap = buildValueMap(forecastValues, forecastTimestamps);

//     // One shared timeline keeps X-axis positions aligned.
//     const timeline = [
//       ...new Set([...observedMap.keys(), ...forecastMap.keys()]),
//     ].sort((a, b) => a - b);

//     const observed = timeline.map((timestamp) => ({
//       value: observedMap.has(timestamp) ? observedMap.get(timestamp) : null,
//       label: "",
//       date: timestamp,
//     }));

//     const forecast = timeline.map((timestamp) => ({
//       value: forecastMap.has(timestamp) ? forecastMap.get(timestamp) : null,
//       label: "",
//       date: timestamp,
//     }));

//     // Downsample BOTH using identical indexes.
//     const sampled = downsampleTimeline(observed, forecast, MAX_RENDER_POINTS);

//     // const labeledObserved = addStartEndLabels(sampled.observed);

//     const labeledObserved = addDateLabels(sampled.observed, 6);

//     const labeledForecast = sampled.forecast.map((point, index) => ({
//       ...point,
//       label: labeledObserved[index]?.label ?? "",
//     }));

//     const allValues = [...observedMap.values(), ...forecastMap.values()];

//     const rawMaxValue = allValues.length > 0 ? Math.max(...allValues) : 1;

//     const safeMaxValue = Number.isFinite(rawMaxValue)
//       ? Math.ceil(rawMaxValue * 1.1)
//       : 1;

//     return {
//       observedData: labeledObserved,
//       forecastData: labeledForecast,
//       maxValue: Math.max(1, safeMaxValue),
//     };
//   }, [values, timestamps, forecastValues, forecastTimestamps]);
//   const hasObserved = observedData.some((point) => point.value !== null);

//   const hasForecast = forecastData.some((point) => point.value !== null);

//   const zoomIn = () => {
//     setZoomLevel((previous) =>
//       Math.min(Number((previous + ZOOM_STEP).toFixed(2)), MAX_ZOOM),
//     );
//   };

//   const zoomOut = () => {
//     setZoomLevel((previous) =>
//       Math.max(Number((previous - ZOOM_STEP).toFixed(2)), MIN_ZOOM),
//     );
//   };

//   const resetZoom = () => {
//     setZoomLevel(1);
//   };

//   if (!hasObserved && !hasForecast) {
//     return (
//       <View style={styles.empty}>
//         <Text style={styles.emptyText}>No data available</Text>
//       </View>
//     );
//   }

//   /*
//    * Keep points close.
//    */
//   const spacing = Math.max(3, Math.round(BASE_SPACING * zoomLevel));

//   /*
//    * Calculate chart width safely.
//    */
//   const desiredWidth = observedData.length * spacing + 40;

//   const calculatedWidth = Math.min(
//     Math.max(chartWidth - 55, desiredWidth),
//     MAX_CHART_WIDTH,
//   );

//   return (
//     <View style={[styles.container, { width: chartWidth }]}>
//       <View style={styles.titleRow}>
//         <Text style={styles.title}>{title}</Text>

//         <View style={styles.zoomControls}>
//           <Pressable
//             onPress={zoomOut}
//             disabled={zoomLevel <= MIN_ZOOM}
//             style={[
//               styles.zoomButton,
//               zoomLevel <= MIN_ZOOM && styles.disabledZoomButton,
//             ]}
//           >
//             <Text style={styles.zoomButtonText}>−</Text>
//           </Pressable>

//           <Pressable onPress={resetZoom} style={styles.zoomLevelButton}>
//             <Text style={styles.zoomLevelText}>
//               {Math.round(zoomLevel * 100)}%
//             </Text>
//           </Pressable>

//           <Pressable
//             onPress={zoomIn}
//             disabled={zoomLevel >= MAX_ZOOM}
//             style={[
//               styles.zoomButton,
//               zoomLevel >= MAX_ZOOM && styles.disabledZoomButton,
//             ]}
//           >
//             <Text style={styles.zoomButtonText}>+</Text>
//           </Pressable>
//         </View>
//       </View>

//       <View style={styles.legend}>
//         {hasObserved && (
//           <View style={styles.legendItem}>
//             <View style={[styles.legendLine, styles.observed]} />

//             <Text style={styles.legendText}>Observed</Text>
//           </View>
//         )}

//         {hasForecast && (
//           <View style={styles.legendItem}>
//             <View style={[styles.legendLine, styles.forecast]} />

//             <Text style={styles.legendText}>Forecast</Text>
//           </View>
//         )}
//       </View>

//       <ScrollView
//         horizontal
//         nestedScrollEnabled
//         showsHorizontalScrollIndicator
//         contentContainerStyle={styles.chartScrollContent}
//       >
//         <LineChart
//           data={observedData}
//           data2={forecastData}
//           width={calculatedWidth}
//           height={CHART_HEIGHT}
//           curved={false}
//           color1="#7C3AED"
//           color2="#2563EB"
//           thickness1={2.5}
//           thickness2={2.5}
//           hideDataPoints={observedData.length > 80}
//           hideDataPoints2={forecastData.length > 80}
//           dataPointsColor1="#7C3AED"
//           dataPointsColor2="#2563EB"
//           dataPointsRadius1={3}
//           dataPointsRadius2={3}
//           // IMPORTANT: do not connect across null gaps
//           interpolateMissingValues={false}
//           spacing={spacing}
//           initialSpacing={10}
//           endSpacing={15}
//           hideRules={false}
//           rulesColor="#DDDDDD"
//           yAxisTextStyle={styles.axisText}
//           xAxisLabelTextStyle={styles.axisText}
//           xAxisLabelsHeight={40}
//           xAxisLabelsVerticalShift={5}
//           xAxisColor="#CCCCCC"
//           maxValue={maxValue}
//           noOfSections={4}
//           isAnimated={false}
//           adjustToWidth={false}
//         />
//       </ScrollView>
//     </View>
//   );
// }

// const styles = StyleSheet.create({
//   container: {
//     paddingVertical: 8,
//   },

//   titleRow: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginBottom: 10,
//   },

//   title: {
//     flex: 1,
//     fontSize: 15,
//     fontWeight: "700",
//     color: "#222222",
//     marginRight: 10,
//   },

//   zoomControls: {
//     flexDirection: "row",
//     alignItems: "center",
//   },

//   zoomButton: {
//     width: 32,
//     height: 32,
//     borderRadius: 6,
//     backgroundColor: "#155EEF",
//     justifyContent: "center",
//     alignItems: "center",
//   },

//   disabledZoomButton: {
//     backgroundColor: "#CCCCCC",
//   },

//   zoomButtonText: {
//     color: "#FFFFFF",
//     fontSize: 22,
//     fontWeight: "600",
//     lineHeight: 24,
//   },

//   zoomLevelButton: {
//     minWidth: 52,
//     height: 32,
//     marginHorizontal: 5,
//     borderRadius: 6,
//     backgroundColor: "#EEF4FF",
//     justifyContent: "center",
//     alignItems: "center",
//   },

//   zoomLevelText: {
//     fontSize: 11,
//     fontWeight: "600",
//     color: "#155EEF",
//   },

//   legend: {
//     flexDirection: "row",
//     gap: 18,
//     marginBottom: 10,
//   },

//   legendItem: {
//     flexDirection: "row",
//     alignItems: "center",
//   },

//   legendLine: {
//     width: 20,
//     height: 3,
//     marginRight: 6,
//   },

//   observed: {
//     backgroundColor: "#7C3AED",
//   },

//   forecast: {
//     backgroundColor: "#2563EB",
//   },

//   legendText: {
//     fontSize: 11,
//     color: "#555555",
//   },

//   axisText: {
//     fontSize: 10,
//     color: "#666666",
//   },

//   chartScrollContent: {
//     paddingRight: 10,
//   },

//   empty: {
//     padding: 20,
//     alignItems: "center",
//   },

//   emptyText: {
//     color: "#777777",
//     fontSize: 13,
//   },
// });

// import { useMemo } from "react";
// import { ScrollView, StyleSheet, Text, View } from "react-native";
// import { LineChart } from "react-native-gifted-charts";

// const CHART_HEIGHT = 190;

// function toNumber(value) {
//   if (value === null || value === undefined || value === "") {
//     return null;
//   }

//   const number = Number(value);
//   return Number.isFinite(number) ? number : null;
// }

// function getTimestamp(value) {
//   if (!value) return null;

//   const timestamp = new Date(String(value).replace(" ", "T")).getTime();

//   return Number.isFinite(timestamp) ? timestamp : null;
// }

// function formatDate(timestamp) {
//   if (!timestamp) return "";

//   return new Date(timestamp).toLocaleDateString("en-US", {
//     month: "2-digit",
//     day: "numeric",
//   });
// }

// function buildValueMap(values, timestamps) {
//   const map = new Map();

//   if (!Array.isArray(values) || !Array.isArray(timestamps)) {
//     return map;
//   }

//   values.forEach((value, index) => {
//     const timestamp = getTimestamp(timestamps[index]);
//     const number = toNumber(value);

//     if (timestamp !== null && number !== null) {
//       map.set(timestamp, number);
//     }
//   });

//   return map;
// }

// export default function SensorChart({
//   title,
//   values = [],
//   timestamps = [],
//   forecastValues = [],
//   forecastTimestamps = [],
//   yAxisLabel = "",
//   chartWidth = 300,
// }) {
//   const { observedData, forecastData, maxValue } = useMemo(() => {
//     const observedMap = buildValueMap(values, timestamps);

//     const forecastMap = buildValueMap(forecastValues, forecastTimestamps);

//     // Combine and sort all observed and forecast timestamps.
//     const timeline = [
//       ...new Set([...observedMap.keys(), ...forecastMap.keys()]),
//     ].sort((a, b) => a - b);

//     // Both datasets use exactly the same timeline.
//     const observed = timeline.map((timestamp) => ({
//       value: observedMap.has(timestamp) ? observedMap.get(timestamp) : null,
//       label: formatDate(timestamp),
//       date: timestamp,
//     }));

//     const forecast = timeline.map((timestamp) => ({
//       value: forecastMap.has(timestamp) ? forecastMap.get(timestamp) : null,
//       label: formatDate(timestamp),
//       date: timestamp,
//     }));

//     const allValues = [...observedMap.values(), ...forecastMap.values()];

//     return {
//       observedData: observed,
//       forecastData: forecast,
//       maxValue: Math.max(1, ...allValues) * 1.1,
//     };
//   }, [values, timestamps, forecastValues, forecastTimestamps]);

//   const hasObserved = observedData.some((point) => point.value !== null);
//   const hasForecast = forecastData.some((point) => point.value !== null);

//   if (!hasObserved && !hasForecast) {
//     return (
//       <View style={styles.empty}>
//         <Text style={styles.emptyText}>No data available</Text>
//       </View>
//     );
//   }

//   const spacing = 35;
//   const calculatedWidth = Math.max(
//     chartWidth - 55,
//     observedData.length * spacing,
//   );

//   return (
//     <View style={[styles.container, { width: chartWidth }]}>
//       <Text style={styles.title}>{title}</Text>

//       <View style={styles.legend}>
//         {hasObserved && (
//           <View style={styles.legendItem}>
//             <View style={[styles.legendLine, styles.observed]} />
//             <Text style={styles.legendText}>Observed</Text>
//           </View>
//         )}

//         {hasForecast && (
//           <View style={styles.legendItem}>
//             <View style={[styles.legendLine, styles.forecast]} />
//             <Text style={styles.legendText}>Forecast</Text>
//           </View>
//         )}
//       </View>

//       <ScrollView
//         horizontal
//         showsHorizontalScrollIndicator
//         nestedScrollEnabled
//         contentContainerStyle={styles.chartScrollContent}
//       >
//         <LineChart
//           data={observedData}
//           data2={forecastData}
//           width={calculatedWidth}
//           height={CHART_HEIGHT}
//           // Smooth curves
//           curved
//           curvature={0.2}
//           // Separate area fills
//           areaChart1
//           areaChart2
//           startFillColor1="#7C3AED"
//           endFillColor1="#7C3AED"
//           startOpacity1={0.28}
//           endOpacity1={0.02}
//           startFillColor2="#2563EB"
//           endFillColor2="#2563EB"
//           startOpacity2={0.25}
//           endOpacity2={0.02}
//           gradientDirection="vertical"
//           // Line colors
//           color1="#7C3AED"
//           color2="#2563EB"
//           thickness1={2.5}
//           thickness2={2.5}
//           // Data points
//           hideDataPoints={false}
//           hideDataPoints2={false}
//           dataPointsColor1="#7C3AED"
//           dataPointsColor2="#2563EB"
//           dataPointsRadius1={3}
//           dataPointsRadius2={3}
//           // Preserve timestamp alignment
//           interpolateMissingValues={false}
//           spacing={spacing}
//           initialSpacing={10}
//           endSpacing={15}
//           hideRules={false}
//           rulesColor="#DDDDDD"
//           yAxisTextStyle={styles.axisText}
//           xAxisLabelTextStyle={styles.axisText}
//           xAxisLabelsHeight={45}
//           xAxisLabelsVerticalShift={5}
//           xAxisColor="#CCCCCC"
//           yAxisLabelSuffix={yAxisLabel}
//           maxValue={maxValue}
//           noOfSections={4}
//           isAnimated={false}
//           adjustToWidth={false}
//         />
//       </ScrollView>
//     </View>
//   );
// }

// const styles = StyleSheet.create({
//   container: {
//     paddingVertical: 8,
//   },
//   title: {
//     fontSize: 15,
//     fontWeight: "700",
//     color: "#222222",
//     marginBottom: 10,
//   },
//   legend: {
//     flexDirection: "row",
//     gap: 18,
//     marginBottom: 10,
//   },
//   legendItem: {
//     flexDirection: "row",
//     alignItems: "center",
//   },
//   legendLine: {
//     width: 20,
//     height: 3,
//     marginRight: 6,
//   },
//   observed: {
//     backgroundColor: "#7C3AED",
//   },
//   forecast: {
//     backgroundColor: "#2563EB",
//   },
//   legendText: {
//     fontSize: 11,
//     color: "#555555",
//   },
//   axisText: {
//     fontSize: 10,
//     color: "#666666",
//   },
//   chartScrollContent: {
//     paddingRight: 10,
//   },
//   empty: {
//     padding: 20,
//     alignItems: "center",
//   },
//   emptyText: {
//     color: "#777777",
//     fontSize: 13,
//   },
// });

// import { useMemo } from "react";
// import { ScrollView, StyleSheet, Text, View } from "react-native";
// import { LineChart } from "react-native-gifted-charts";

// const CHART_HEIGHT = 190;
// const MAX_CHART_POINTS = 100;

// const FLOOD_COLORS = {
//   action: "#EBD700",
//   minor: "#FFA500",
//   moderate: "#E10000",
//   major: "#800080",
// };

// function toNumber(value) {
//   if (value === null || value === undefined || value === "") {
//     return null;
//   }

//   const number = Number(value);
//   return Number.isFinite(number) ? number : null;
// }

// function formatDate(value) {
//   if (!value) return "";

//   const date = new Date(String(value).replace(" ", "T"));

//   if (Number.isNaN(date.getTime())) return "";

//   return date.toLocaleString("en-US", {
//     month: "2-digit",
//     day: "numeric",
//   });
// }

// function downsamplePoints(points, maxPoints = MAX_CHART_POINTS) {
//   if (points.length <= maxPoints) return points;

//   const result = [];
//   const interval = (points.length - 1) / (maxPoints - 1);

//   for (let i = 0; i < maxPoints; i++) {
//     result.push(points[Math.round(i * interval)]);
//   }

//   return result;
// }

// function buildChartPoints(values, timestamps) {
//   if (!Array.isArray(values) || !Array.isArray(timestamps)) {
//     return [];
//   }

//   const points = values
//     .map((value, index) => {
//       const number = toNumber(value);

//       if (number === null || !timestamps[index]) {
//         return null;
//       }

//       return {
//         value: number,
//         label: formatDate(timestamps[index]),
//         date: timestamps[index],
//       };
//     })
//     .filter(Boolean);

//   return downsamplePoints(points);
// }

// export default function SensorChart({
//   title,
//   observedValues = [],
//   observedTimestamps = [],
//   forecastValues = [],
//   forecastTimestamps = [],
//   yAxisLabel = "",
//   floodLevels,
//   chartWidth = 300,
// }) {
//   const { chartData, maxValue, referenceLines } = useMemo(() => {
//     const observed = buildChartPoints(observedValues, observedTimestamps).map(
//       (point) => ({
//         ...point,
//         dataPointColor: "#219653",
//         color: "#219653",
//       }),
//     );

//     const forecast = buildChartPoints(forecastValues, forecastTimestamps).map(
//       (point) => ({
//         ...point,
//         dataPointColor: "#36A2EB",
//         color: "#36A2EB",
//       }),
//     );

//     const allValues = [
//       ...observed.map((p) => p.value),
//       ...forecast.map((p) => p.value),
//     ];

//     const thresholds = Object.entries(FLOOD_COLORS)
//       .map(([level, color]) => ({
//         level,
//         color,
//         value: toNumber(floodLevels?.[level]),
//       }))
//       .filter((item) => item.value !== null);

//     const highest = Math.max(
//       1,
//       ...allValues,
//       ...thresholds.map((t) => t.value),
//     );

//     const maxValue = highest + Math.abs(highest) * 0.1;

//     const referenceLines = thresholds.map((item) => ({
//       value: item.value,
//       color: item.color,
//       thickness: 2,
//       dashWidth: 0,
//       dashGap: 0,
//     }));

//     return {
//       chartData: [...observed, ...forecast],
//       maxValue,
//       referenceLines,
//     };
//   }, [
//     observedValues,
//     observedTimestamps,
//     forecastValues,
//     forecastTimestamps,
//     floodLevels,
//   ]);

//   if (!chartData.length) {
//     return (
//       <View style={styles.empty}>
//         <Text style={styles.emptyText}>
//           No observed or forecast data available
//         </Text>
//       </View>
//     );
//   }

//   const spacing = 35;

//   const chartWidthCalculated = Math.max(
//     chartWidth - 55,
//     chartData.length * spacing,
//   );

//   return (
//     <View style={[styles.container, { width: chartWidth }]}>
//       <Text style={styles.title}>{title}</Text>

//       <View style={styles.legend}>
//         <View style={styles.legendItem}>
//           <View style={[styles.legendLine, styles.observed]} />
//           <Text style={styles.legendText}>Observed</Text>
//         </View>

//         <View style={styles.legendItem}>
//           <View style={[styles.legendLine, styles.forecast]} />
//           <Text style={styles.legendText}>Forecast</Text>
//         </View>
//       </View>

//       <ScrollView
//         horizontal
//         showsHorizontalScrollIndicator
//         nestedScrollEnabled
//         contentContainerStyle={styles.chartScrollContent}
//       >
//         <LineChart
//           data={chartData}
//           areaChart={false}
//           color="#219653"
//           width={chartWidthCalculated}
//           height={CHART_HEIGHT}
//           spacing={spacing}
//           initialSpacing={10}
//           endSpacing={15}
//           thickness={2}
//           hideDataPoints={false}
//           hideRules={false}
//           rulesColor="#DDDDDD"
//           yAxisTextStyle={styles.axisText}
//           xAxisLabelTextStyle={styles.axisText}
//           xAxisLabelsHeight={45}
//           xAxisLabelsVerticalShift={5}
//           xAxisColor="#CCCCCC"
//           yAxisLabelSuffix={yAxisLabel}
//           maxValue={maxValue}
//           noOfSections={4}
//           isAnimated={false}
//           referenceLines={referenceLines}
//         />
//       </ScrollView>
//     </View>
//   );
// }

// const styles = StyleSheet.create({
//   container: {
//     paddingVertical: 10,
//   },
//   title: {
//     fontSize: 16,
//     fontWeight: "600",
//     marginBottom: 10,
//     color: "#222222",
//   },
//   legend: {
//     flexDirection: "row",
//     marginBottom: 10,
//   },
//   legendItem: {
//     flexDirection: "row",
//     alignItems: "center",
//   },
//   legendLine: {
//     width: 20,
//     height: 3,
//     marginRight: 6,
//   },
//   observed: {
//     backgroundColor: "#219653",
//   },
//   forecast: {
//     backgroundColor: "#36A2EB",
//   },
//   legendText: {
//     fontSize: 12,
//     color: "#555555",
//   },
//   axisText: {
//     fontSize: 10,
//     color: "#666666",
//   },
//   chartScrollContent: {
//     paddingRight: 10,
//   },
//   empty: {
//     padding: 20,
//     alignItems: "center",
//   },
//   emptyText: {
//     color: "#777777",
//     fontSize: 13,
//   },
// });

// import { useMemo } from "react";
// import { ScrollView, StyleSheet, Text, View } from "react-native";
// import { LineChart } from "react-native-gifted-charts";

// const CHART_HEIGHT = 190;
// const MAX_CHART_POINTS = 100;

// const FLOOD_COLORS = {
//   action: "#EBD700",
//   minor: "#FFA500",
//   moderate: "#E10000",
//   major: "#800080",
// };

// function toNumber(value) {
//   if (value === null || value === undefined || value === "") {
//     return null;
//   }

//   const number = Number(value);
//   return Number.isFinite(number) ? number : null;
// }

// function formatDate(value) {
//   if (!value) return "";

//   // Handle timestamps consistently.
//   const date = new Date(String(value).replace(" ", "T"));

//   if (Number.isNaN(date.getTime())) return "";

//   return date.toLocaleString("en-US", {
//     month: "2-digit",
//     day: "numeric",
//     // hour: "numeric",
//     // hour12: true,
//   });
// }

// function downsamplePoints(points, maxPoints = MAX_CHART_POINTS) {
//   if (points.length <= maxPoints) {
//     return points;
//   }

//   const result = [];
//   const interval = (points.length - 1) / (maxPoints - 1);

//   for (let i = 0; i < maxPoints; i++) {
//     result.push(points[Math.round(i * interval)]);
//   }

//   return result;
// }

// function buildForecastPoints(values, timestamps) {
//   if (!Array.isArray(values) || !Array.isArray(timestamps)) {
//     return [];
//   }

//   const points = values
//     .map((value, index) => {
//       const number = toNumber(value);

//       if (number === null || !timestamps[index]) {
//         return null;
//       }

//       return {
//         value: number,
//         label: formatDate(timestamps[index]),
//         date: timestamps[index],
//       };
//     })
//     .filter(Boolean);

//   return downsamplePoints(points);
// }

// export default function SensorChart({
//   title,
//   forecastValues = [],
//   forecastTimestamps = [],
//   yAxisLabel = "",
//   floodLevels,
//   chartWidth = 300,
// }) {
//   const { forecastData, maxValue, referenceLines } = useMemo(() => {
//     const forecastData = buildForecastPoints(
//       forecastValues,
//       forecastTimestamps,
//     ).map((point) => ({
//       value: point.value,
//       label: point.label,
//       date: point.date,
//     }));

//     const thresholds = Object.entries(FLOOD_COLORS)
//       .map(([level, color]) => ({
//         level,
//         color,
//         value: toNumber(floodLevels?.[level]),
//       }))
//       .filter((item) => item.value !== null);

//     const allValues = [
//       ...forecastData.map((point) => point.value),
//       ...thresholds.map((item) => item.value),
//     ];

//     const highest = allValues.length ? Math.max(...allValues) : 1;

//     const lowest = allValues.length ? Math.min(...allValues) : 0;

//     const maxValue = Math.max(1, highest + Math.abs(highest) * 0.1, lowest + 1);

//     const referenceLines = thresholds.map((item) => ({
//       value: item.value,
//       color: item.color,
//       thickness: 2,
//       dashWidth: 0,
//       dashGap: 0,
//     }));

//     return {
//       forecastData,
//       maxValue,
//       referenceLines,
//     };
//   }, [forecastValues, forecastTimestamps, floodLevels]);

//   if (!forecastData.length) {
//     return (
//       <View style={styles.empty}>
//         <Text style={styles.emptyText}>No forecast data available</Text>
//       </View>
//     );
//   }

//   const spacing = 35;

//   const chartWidthCalculated = Math.max(
//     chartWidth - 55,
//     forecastData.length * spacing,
//   );

//   console.log("FORECAST CHART:", {
//     points: forecastData.length,
//     firstPoint: forecastData[0],
//     lastPoint: forecastData[forecastData.length - 1],
//     chartWidth: chartWidthCalculated,
//   });

//   return (
//     <View style={[styles.container, { width: chartWidth }]}>
//       <Text style={styles.title}>{title} Forecast</Text>

//       <View style={styles.legend}>
//         <View style={styles.legendItem}>
//           <View style={[styles.legendLine, styles.forecast]} />
//           <Text style={styles.legendText}>Forecast</Text>
//         </View>
//       </View>

//       <ScrollView
//         horizontal
//         showsHorizontalScrollIndicator
//         nestedScrollEnabled
//         contentContainerStyle={styles.chartScrollContent}
//       >
//         <LineChart
//           data={forecastData}
//           areaChart={false}
//           color="#36A2EB"
//           width={chartWidthCalculated}
//           height={CHART_HEIGHT}
//           spacing={spacing}
//           initialSpacing={10}
//           endSpacing={15}
//           thickness={2}
//           hideDataPoints={false}
//           hideRules={false}
//           rulesColor="#DDDDDD"
//           yAxisTextStyle={styles.axisText}
//           xAxisLabelTextStyle={styles.axisText}
//           xAxisLabelsHeight={45}
//           xAxisLabelsVerticalShift={5}
//           xAxisColor="#CCCCCC"
//           yAxisLabelSuffix={yAxisLabel}
//           maxValue={maxValue}
//           noOfSections={4}
//           isAnimated={false}
//           referenceLines={referenceLines}
//         />
//       </ScrollView>
//     </View>
//   );
// }

// const styles = StyleSheet.create({
//   container: {
//     paddingVertical: 10,
//   },
//   title: {
//     fontSize: 16,
//     fontWeight: "600",
//     marginBottom: 10,
//     color: "#222222",
//   },
//   legend: {
//     flexDirection: "row",
//     marginBottom: 10,
//   },
//   legendItem: {
//     flexDirection: "row",
//     alignItems: "center",
//   },
//   legendLine: {
//     width: 20,
//     height: 3,
//     marginRight: 6,
//   },
//   forecast: {
//     backgroundColor: "#36A2EB",
//   },
//   legendText: {
//     fontSize: 12,
//     color: "#555555",
//   },
//   axisText: {
//     fontSize: 10,
//     color: "#666666",
//   },
//   chartScrollContent: {
//     paddingRight: 10,
//   },
//   empty: {
//     padding: 20,
//     alignItems: "center",
//   },
//   emptyText: {
//     color: "#777777",
//     fontSize: 13,
//   },
// });
