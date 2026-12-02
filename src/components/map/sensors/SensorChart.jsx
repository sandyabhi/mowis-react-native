import { useMemo } from "react";

import { ScrollView, StyleSheet, Text, View } from "react-native";

import {
  Area,
  CartesianChart,
  Line,
  useChartTransformState,
} from "victory-native";

const CHART_HEIGHT = 450;

const BASE_SPACING = 2;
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
    const time = minTime + ((maxTime - minTime) * i) / (tickCount - 1);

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
  const { state: transformState } = useChartTransformState({
    scaleX: 1,
    scaleY: 1,
  });

  const MIN_ZOOM = 1;
  const MAX_ZOOM = 8;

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

  // const calculatedWidth = Math.max(
  //   chartWidth - 50,
  //   chartData.length * BASE_SPACING + 50,
  // );

  const calculatedWidth = Math.max(
    chartWidth - 65,
    chartData.length * BASE_SPACING,
  );

  const xAxisTicks = useMemo(
    () => getXAxisTicks(chartData, calculatedWidth),
    [chartData, calculatedWidth],
  );

  const xMin = chartData[0].time;
  const xMax = chartData[chartData.length - 1].time;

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
        style={{ flex: 1 }}
      >
        <View style={{ width: calculatedWidth }}>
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
              xAxis={[
                {
                  tickCount: 5,
                  labelColor: "#666666",
                  lineColor: "#DDDDDD",
                  formatXLabel: (value) => formatDate(Number(value)),
                },
              ]}
              yAxis={[
                {
                  yKeys: ["observed", "forecast"],
                  tickCount: 5,
                  enableRescaling: true,
                  labelColor: "#666666",
                  lineColor: "#DDDDDD",
                  formatYLabel: (value) => Number(value.toFixed(4)).toString(),
                },
              ]}
              domain={{
                x: [xMin, xMax],
              }}
              transformState={transformState}
              transformConfig={{
                pan: {
                  enabled: true,
                  dimensions: ["x"],
                },
                pinch: {
                  enabled: true,
                  dimensions: ["x"],
                },
              }}
              padding={{
                top: 10,
                bottom: 25,
                left: 45,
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
