import { useCallback, useEffect, useMemo, useState } from "react";

import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  runOnJS,
  useAnimatedReaction,
  useSharedValue,
} from "react-native-reanimated";

import {
  Area,
  CartesianChart,
  Line,
  getTransformComponents,
  setScale,
  setTranslate,
  useChartTransformState,
} from "victory-native";

const CHART_HEIGHT = 450;
const WIDTH_FACTOR = 1.5; // chart is 25% wider than the screen; raise slowly (1.5 max suggested)
const MAX_SCALE = 8; // zoom limit, keeps rendering cheap
const SLACK_X = 24; // px you can drag past the data edge before it snaps back
const SLACK_Y = 24;
const LABEL_THROTTLE_MS = 60;
const PAD = { top: 10, bottom: 25, left: 45, right: 0 };
const IDENTITY_VIEW = { sx: 1, sy: 1, tx: 0, ty: 0 };
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const BASE_LABELS = 3; // labels shown at normal zoom
const MAX_LABELS = 8; // cap when zoomed in
const MIN_LABEL_PX = 70; // minimum horizontal room per label
// Candidate intervals, smallest to largest.
const NICE_STEPS = [
  1 * HOUR,
  2 * HOUR,
  3 * HOUR,
  6 * HOUR,
  12 * HOUR,
  1 * DAY,
  2 * DAY,
  3 * DAY,
  5 * DAY,
  7 * DAY,
  14 * DAY,
  30 * DAY,
];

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

function getYAxisScale(data, tickCount = 5) {
  const values = data.flatMap((point) =>
    [
      point.observed,
      point.forecast,
      point.action,
      point.minor,
      point.moderate,
      point.major,
    ].filter((value) => value !== null && Number.isFinite(value)),
  );

  if (values.length === 0) {
    return { min: 0, max: 1 };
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

  return {
    min: Math.floor(min / niceStep) * niceStep,
    max: Math.ceil(max / niceStep) * niceStep,
  };
}

function formatDate(timestamp, spanMs) {
  const date = new Date(timestamp);
  if (spanMs < 3 * 24 * 3600 * 1000) {
    return date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
    });
  }
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

const clampNum = (v, lo, hi) => {
  "worklet";
  return Math.min(Math.max(v, lo), hi);
};

export default function SensorChart({
  values = [],
  timestamps = [],
  forecastValues = [],
  forecastTimestamps = [],
  yAxisLabel = "",
  chartWidth = 300,

  // Flood-level props
  floodLevels = null,
  showFloodLevels = false,
}) {
  const { state: transformState } = useChartTransformState({
    scaleX: 1,
    scaleY: 1,
  });

  // Visible window (screen) and the slightly wider chart canvas.
  const viewportWidth = Math.max(200, chartWidth - 45);
  const canvasWidth = Math.round(viewportWidth * WIDTH_FACTOR);

  const viewportSV = useSharedValue(viewportWidth);
  useEffect(() => {
    viewportSV.value = viewportWidth;
  }, [viewportWidth, viewportSV]);

  // Plot bounds: state for labels, shared value for the UI-thread clamp.
  const [bounds, setBounds] = useState({
    left: PAD.left,
    right: canvasWidth - PAD.right,
    top: PAD.top,
    bottom: CHART_HEIGHT - PAD.bottom,
  });
  const boundsSV = useSharedValue(bounds);

  const handleBoundsChange = useCallback(
    (b) => {
      boundsSV.value = b;
      setBounds(b);
    },
    [boundsSV],
  );

  // Current transform, mirrored to JS so axis labels follow it.
  const [view, setView] = useState(IDENTITY_VIEW);
  const lastPush = useSharedValue(0);

  const pushView = (m) => {
    "worklet";
    const c = getTransformComponents(m);
    runOnJS(setView)({
      sx: c.scaleX,
      sy: c.scaleY,
      tx: c.translateX,
      ty: c.translateY,
    });
  };

  // Throttled label updates while the gesture is running.
  useAnimatedReaction(
    () => transformState.matrix.value,
    (m) => {
      const now = Date.now();
      if (now - lastPush.value < LABEL_THROTTLE_MS) return;
      lastPush.value = now;
      pushView(m);
    },
  );

  // Clamp when the gesture ends: data can't leave the visible window.
  useAnimatedReaction(
    () => transformState.panActive.value || transformState.zoomActive.value,
    (active, prev) => {
      if (!prev || active) return;

      const m = transformState.matrix.value;
      const c = getTransformComponents(m);
      const { left, right, top, bottom } = boundsSV.value;
      const V = viewportSV.value;
      if (right <= left || bottom <= top) return;

      const sx = clampNum(c.scaleX, 1, MAX_SCALE);
      const sy = clampNum(c.scaleY, 1, MAX_SCALE);

      // Left data edge can't pass its start; right data edge can't pass the screen edge.
      const tx = clampNum(
        c.translateX,
        V - right * sx - SLACK_X,
        left * (1 - sx) + SLACK_X,
      );
      const ty = clampNum(
        c.translateY,
        bottom * (1 - sy) - SLACK_Y,
        top * (1 - sy) + SLACK_Y,
      );

      const next = setTranslate(setScale(m, sx, sy), tx, ty);
      transformState.matrix.value = next;
      pushView(next);
    },
  );

  // Reset to the initial state.
  const handleReset = useCallback(() => {
    const m = transformState.matrix.value;
    transformState.matrix.value = setTranslate(setScale(m, 1, 1), 0, 0);
    setView(IDENTITY_VIEW);
  }, [transformState]);

  const isTransformed =
    Math.abs(view.sx - 1) > 0.001 ||
    Math.abs(view.sy - 1) > 0.001 ||
    Math.abs(view.tx) > 0.5 ||
    Math.abs(view.ty) > 0.5;

  /*
   * Build the shared timeline for observed,
   * forecast, and flood-level series.
   */
  const chartData = useMemo(() => {
    const observedMap = buildValueMap(values, timestamps);
    const forecastMap = buildValueMap(forecastValues, forecastTimestamps);

    const timeline = [
      ...new Set([...observedMap.keys(), ...forecastMap.keys()]),
    ].sort((a, b) => a - b);

    const action = showFloodLevels ? toNumber(floodLevels?.action) : null;
    const minor = showFloodLevels ? toNumber(floodLevels?.minor) : null;
    const moderate = showFloodLevels ? toNumber(floodLevels?.moderate) : null;
    const major = showFloodLevels ? toNumber(floodLevels?.major) : null;

    return timeline.map((timestamp) => ({
      time: timestamp,
      observed: observedMap.has(timestamp) ? observedMap.get(timestamp) : null,
      forecast: forecastMap.has(timestamp) ? forecastMap.get(timestamp) : null,
      action,
      minor,
      moderate,
      major,
    }));
  }, [
    values,
    timestamps,
    forecastValues,
    forecastTimestamps,
    floodLevels,
    showFloodLevels,
  ]);

  const hasObserved = chartData.some((point) => point.observed !== null);
  const hasForecast = chartData.some((point) => point.forecast !== null);
  const hasAction = chartData.some((point) => point.action !== null);
  const hasMinor = chartData.some((point) => point.minor !== null);
  const hasModerate = chartData.some((point) => point.moderate !== null);
  const hasMajor = chartData.some((point) => point.major !== null);

  const yScale = useMemo(() => getYAxisScale(chartData, 5), [chartData]);

  // Axis ticks for what is currently visible on screen.
  // const { xTicks, yTicks } = useMemo(() => {
  //   if (!chartData.length) return { xTicks: [], yTicks: [] };

  //   const { left, right, top, bottom } = bounds;
  //   const W = right - left;
  //   const H = bottom - top;
  //   if (W <= 0 || H <= 0) return { xTicks: [], yTicks: [] };

  //   const xMin = chartData[0].time;
  //   const xMax = chartData[chartData.length - 1].time;
  //   const xRange = xMax - xMin || 1;

  //   const ratioAt = (px) => ((px - view.tx) / view.sx - left) / W;
  //   const valueAt = (py) => {
  //     const orig = (py - view.ty) / view.sy;
  //     return yScale.max - ((orig - top) / H) * (yScale.max - yScale.min);
  //   };

  //   const visibleSpan = ((viewportWidth - left) / view.sx / W) * xRange;
  //   const xCount = Math.max(2, Math.floor((viewportWidth - left) / 100));
  //   const xt = [];
  //   for (let i = 0; i < xCount; i++) {
  //     const px = left + ((viewportWidth - left) * i) / (xCount - 1);
  //     const ratio = ratioAt(px);
  //     if (ratio < -0.001 || ratio > 1.001) continue; // outside the data
  //     xt.push({ px, label: formatDate(xMin + ratio * xRange, visibleSpan) });
  //   }

  //   const yt = [];
  //   for (let i = 0; i < 5; i++) {
  //     const py = top + (H * i) / 4;
  //     yt.push({ py, label: Number(valueAt(py).toFixed(2)).toString() });
  //   }

  //   return { xTicks: xt, yTicks: yt };
  // }, [chartData, bounds, view, yScale, viewportWidth]);

  // Axis ticks for what is currently visible on screen.
  const { xTicks, yTicks } = useMemo(() => {
    if (!chartData.length) return { xTicks: [], yTicks: [] };

    const { left, right, top, bottom } = bounds;
    const W = right - left;
    const H = bottom - top;
    if (W <= 0 || H <= 0) return { xTicks: [], yTicks: [] };

    const xMin = chartData[0].time;
    const xMax = chartData[chartData.length - 1].time;
    const xRange = xMax - xMin || 1;

    const ratioAt = (px) => ((px - view.tx) / view.sx - left) / W;
    const valueAt = (py) => {
      const orig = (py - view.ty) / view.sy;
      return yScale.max - ((orig - top) / H) * (yScale.max - yScale.min);
    };

    // --- X ticks on calendar-friendly intervals ---
    const plotPx = viewportWidth - left;
    const visStart = Math.max(xMin, xMin + ratioAt(left) * xRange);
    const visEnd = Math.min(xMax, xMin + ratioAt(viewportWidth) * xRange);
    const visSpan = Math.max(1, visEnd - visStart);

    // ~3 labels at normal zoom, more as you zoom in, limited by screen room.
    const maxByWidth = Math.max(2, Math.floor(plotPx / MIN_LABEL_PX));
    const target = Math.min(
      maxByWidth,
      MAX_LABELS,
      Math.max(BASE_LABELS, Math.round(BASE_LABELS * view.sx)),
    );

    const wanted = visSpan / target;
    const step =
      NICE_STEPS.find((s) => s >= wanted) ?? NICE_STEPS[NICE_STEPS.length - 1];

    // Anchor to the first local midnight of the data so labels don't shift while panning.
    const anchorDate = new Date(xMin);
    anchorDate.setHours(0, 0, 0, 0);
    let anchor = anchorDate.getTime();
    if (anchor < xMin) anchor += DAY;

    const xt = [];
    const kStart = Math.ceil((visStart - anchor) / step);
    for (let t = anchor + kStart * step; t <= visEnd; t += step) {
      const px = (left + ((t - xMin) / xRange) * W) * view.sx + view.tx;
      xt.push({
        px,
        // Include the hour only when the interval is shorter than a day.
        label: formatDate(t, step < DAY ? 0 : Infinity),
      });
    }

    // --- Y ticks ---
    const yt = [];
    for (let i = 0; i < 5; i++) {
      const py = top + (H * i) / 4;
      yt.push({ py, label: Number(valueAt(py).toFixed(2)).toString() });
    }

    return { xTicks: xt, yTicks: yt };
  }, [chartData, bounds, view, yScale, viewportWidth]);

  if (!hasObserved && !hasForecast) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>No data available</Text>
      </View>
    );
  }

  const xMin = chartData[0].time;
  const xMax = chartData[chartData.length - 1].time;

  const yKeys = showFloodLevels
    ? ["observed", "forecast", "action", "minor", "moderate", "major"]
    : ["observed", "forecast"];

  return (
    <View>
      <View style={{ flexDirection: "row" }}>
        {/* Y-axis (follows zoom/pan) */}
        <View style={{ flexDirection: "row", width: 45 }}>
          {!!yAxisLabel && (
            <View
              style={{
                width: 14,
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

          <View style={{ flex: 1, height: CHART_HEIGHT }}>
            {yTicks.map((tick, index) => (
              <Text
                key={index}
                style={[
                  styles.axisText,
                  {
                    position: "absolute",
                    right: 1,
                    top: tick.py - 6,
                    fontSize: 9,
                  },
                ]}
              >
                {tick.label}
              </Text>
            ))}
          </View>
        </View>

        {/* Chart: canvas is wider than the screen, clipped to the viewport */}
        <View style={{ width: viewportWidth, overflow: "hidden" }}>
          <View style={{ width: canvasWidth, height: CHART_HEIGHT }}>
            <CartesianChart
              data={chartData}
              xKey="time"
              yKeys={yKeys}
              xAxis={[
                {
                  tickCount: 5,
                  labelColor: "#666666",
                  lineColor: "#DDDDDD",
                  formatXLabel: (value) => formatDate(Number(value), Infinity),
                },
              ]}
              yAxis={[
                {
                  yKeys,
                  tickCount: 5,
                  labelColor: "#666666",
                  lineColor: "#DDDDDD",
                  formatYLabel: (value) => Number(value.toFixed(4)).toString(),
                },
              ]}
              domain={{
                x: [xMin, xMax],
                y: [yScale.min, yScale.max],
              }}
              transformState={transformState}
              transformConfig={{
                pan: { enabled: true, dimensions: ["x", "y"] },
                pinch: { enabled: true, dimensions: ["x", "y"] },
              }}
              onChartBoundsChange={handleBoundsChange}
              padding={PAD}
            >
              {({ points, chartBounds }) => (
                <>
                  {hasObserved && (
                    <>
                      <Area
                        points={points.observed}
                        y0={chartBounds.bottom}
                        color="#7C3AED"
                        opacity={0.2}
                        connectMissingData={false}
                      />
                      <Line
                        points={points.observed}
                        color="#7C3AED"
                        strokeWidth={1}
                        connectMissingData={false}
                      />
                    </>
                  )}

                  {hasForecast && (
                    <>
                      <Area
                        points={points.forecast}
                        y0={chartBounds.bottom}
                        color="#2563EB"
                        opacity={0.2}
                        connectMissingData={false}
                      />
                      <Line
                        points={points.forecast}
                        color="#2563EB"
                        strokeWidth={1}
                        connectMissingData={false}
                      />
                    </>
                  )}

                  {showFloodLevels && hasAction && (
                    <Line
                      points={points.action}
                      color="#EBD700"
                      strokeWidth={2}
                      connectMissingData={false}
                    />
                  )}
                  {showFloodLevels && hasMinor && (
                    <Line
                      points={points.minor}
                      color="orange"
                      strokeWidth={2}
                      connectMissingData={false}
                    />
                  )}
                  {showFloodLevels && hasModerate && (
                    <Line
                      points={points.moderate}
                      color="red"
                      strokeWidth={2}
                      connectMissingData={false}
                    />
                  )}
                  {showFloodLevels && hasMajor && (
                    <Line
                      points={points.major}
                      color="purple"
                      strokeWidth={2}
                      connectMissingData={false}
                    />
                  )}
                </>
              )}
            </CartesianChart>
          </View>

          {/* X-axis dates (follow zoom/pan, pinned to the screen) */}
          <View style={{ height: 30, width: viewportWidth }}>
            {xTicks.map((tick, index) => (
              <Text
                key={index}
                style={{
                  position: "absolute",
                  left: Math.max(0, Math.min(tick.px - 35, viewportWidth - 70)),
                  width: 70,
                  textAlign: "center",
                  fontSize: 11,
                  color: "#666666",
                }}
              >
                {tick.label}
              </Text>
            ))}
          </View>
        </View>
      </View>

      <Pressable
        onPress={handleReset}
        disabled={!isTransformed}
        hitSlop={8}
        style={[styles.resetButton, !isTransformed && styles.resetDisabled]}
      >
        <Text style={styles.resetText}>Reset</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  axisText: {
    fontSize: 10,
    color: "#666666",
  },
  empty: {
    height: CHART_HEIGHT,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyText: {
    color: "#888888",
  },
  resetButton: {
    alignSelf: "center",
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: "#155EEF",
  },
  resetDisabled: {
    opacity: 0.35,
  },
  resetText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#FFFFFF",
  },
});
