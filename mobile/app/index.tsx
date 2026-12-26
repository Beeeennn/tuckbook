import { appName } from "../shared/brand";
import { groupPins, extent } from "../shared/mapGroups";
import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  StatusBar,
  Text,
  View,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MapView, { Marker } from "react-native-maps";
import { Image } from "expo-image";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import * as Picker from "expo-image-picker";
import * as Manipulator from "expo-image-manipulator";
import * as FS from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as Library from "expo-media-library";
import NetInfo from "@react-native-community/netinfo";

const origin =
  process.env.EXPO_PUBLIC_DEMO_URL ??
  (Platform.OS === "android"
    ? "http://10.0.2.2:4173"
    : "http://127.0.0.1:4173");
type Pin = {
  id: string;
  title: string;
  city: string;
  country: string;
  lat: number;
  lng: number;
  venue: string;
  plain?: boolean;
  photoScale?: number;
  image?: string;
};
const palettes = {
  scrapbook: {
    paper: "#fffcf6",
    ink: "#202f2b",
    green: "#205644",
    print: "#fffdf6",
  },
  light: { paper: "#f5f7fa", ink: "#192634", green: "#096658", print: "#fff" },
  dark: {
    paper: "#10161d",
    ink: "#f2f6fa",
    green: "#76ddbf",
    print: "#1c252f",
  },
};
type Theme = keyof typeof palettes;
type Message =
  | { type: "theme"; theme: Theme }
  | { type: "map"; pins: Pin[] }
  | { type: "pick" }
  | { type: "invite"; text: string }
  | { type: "save" | "share"; url: string };
function Pins({
  theme,
  pins,
  close,
  open,
}: {
  theme: Theme;
  pins: Pin[];
  close: () => void;
  open: (id: string) => void;
}) {
  const map = useRef<MapView>(null);
  const styles = themeStyles[theme];

  const [span, zoom] = useState({ x: 80, y: 80 });
  const [size, layout] = useState({ width: 400, height: 700 });
  const [group, select] = useState<Pin[]>([]);
  const scale = pins[0]?.photoScale ?? 1;
  const compact = size.width / span.x < 6;
  const iconOnly = compact || !!pins[0]?.plain;
  const icon =
    theme === "scrapbook"
      ? require("../shared/thumbtack.svg")
      : require("../shared/map-pin.svg");
  const iconSize = iconOnly ? (compact ? 27 : 32) : 22 * scale;
  const iconHeight = theme === "scrapbook" ? iconSize * 1.2 : iconSize;
  const pinWidth = iconOnly ? iconSize : 76 * scale;
  const pinHeight = iconOnly ? iconHeight : 84 * scale;
  const groups = groupPins(
    pins,
    (span.x * pinWidth) / size.width,
    (span.y * pinHeight) / size.height,
  );
  const coord = (p: Pin) => ({ latitude: p.lat, longitude: p.lng });
  return (
    <Modal visible onRequestClose={close}>
      <SafeAreaView style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.title}>Your events</Text>
          <Pressable onPress={close}>
            <Text style={styles.link}>Done</Text>
          </Pressable>
        </View>
        <MapView
          userInterfaceStyle={theme === "dark" ? "dark" : "light"}
          style={{ flex: 1 }}
          ref={map}
          onLayout={({ nativeEvent: { layout: rect } }) => {
            if (rect.width && rect.height)
              layout({ width: rect.width, height: rect.height });
          }}
          onRegionChangeComplete={(r) => {
            if (r.longitudeDelta && r.latitudeDelta)
              zoom({ x: r.longitudeDelta, y: r.latitudeDelta });
          }}
          onMapReady={() => {
            if (pins.length)
              map.current?.fitToCoordinates(pins.map(coord), {
                animated: false,
                edgePadding: { top: 90, right: 60, bottom: 90, left: 60 },
              });
          }}
        >
          {groups.map(({ items, lng, lat }) => (
            <Marker
              key={items[0].id}
              coordinate={{ latitude: lat, longitude: lng }}
              onPress={() => select(items)}
            >
              {iconOnly ? (
                <View style={styles.iconMarker}>
                  <Image
                    source={icon}
                    style={{ width: iconSize, height: iconHeight }}
                    contentFit="contain"
                  />
                  {items.length > 1 && (
                    <Text style={styles.count}>{items.length}</Text>
                  )}
                </View>
              ) : (
                <View
                  style={{ paddingTop: iconHeight / 2, alignItems: "center" }}
                >
                  <View style={[styles.pin, { padding: 5 * scale }]}>
                    <Image
                      style={{ width: 65 * scale, height: 55 * scale }}
                      source={items[0].image}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.label,
                        { fontSize: 11 * scale, maxWidth: 65 * scale },
                      ]}
                    >
                      {items[0].title}
                    </Text>
                  </View>
                  {items.length > 1 && (
                    <Text style={[styles.count, { top: 0, bottom: undefined }]}>
                      {items.length}
                    </Text>
                  )}
                  <Image
                    source={icon}
                    contentFit="contain"
                    style={{
                      position: "absolute",
                      top: 0,
                      width: iconSize,
                      height: iconHeight,
                      marginLeft: theme === "scrapbook" ? iconSize * 0.22 : 0,
                    }}
                  />
                </View>
              )}
            </Marker>
          ))}
        </MapView>
        {!!group.length && (
          <ScrollView style={{ maxHeight: 230 }}>
            {group.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => open(p.id)}
                style={styles.header}
              >
                <Text style={styles.link}>{p.title}</Text>
                <Text style={styles.text}>{p.venue || p.city}</Text>
              </Pressable>
            ))}
            <Pressable
              style={styles.header}
              onPress={() => {
                const { lat, lng, dx, dy } = extent(group);
                const spread = Math.max(
                  (dx * size.width) / (span.x * pinWidth),
                  (dy * size.height) / (span.y * pinHeight),
                );
                const ratio = spread ? spread / 1.45 : 0.5;
                map.current?.animateToRegion({
                  latitude: lat,
                  longitude: lng,
                  latitudeDelta: span.y * ratio,
                  longitudeDelta: span.x * ratio,
                });
                select([]);
              }}
            >
              <Text style={styles.link}>Zoom to location</Text>
            </Pressable>
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}
export default function Home() {
  const [theme, setTheme] = useState<Theme>("scrapbook");
  const styles = themeStyles[theme];
  const ref = useRef<WebView>(null),
    [pins, setPins] = useState<Pin[] | null>(null);
  function post(type: string, value: unknown) {
    ref.current?.injectJavaScript(
      "window.dispatchEvent(new CustomEvent(" +
        JSON.stringify(type) +
        ",{detail:" +
        JSON.stringify(value) +
        "}));true;",
    );
  }
  useEffect(
    () =>
      NetInfo.addEventListener((state) => post("wifi", state.type === "wifi")),
    [],
  );
  async function receive(ev: WebViewMessageEvent) {
    if (!ev.nativeEvent.url.startsWith(origin + "/")) return;
    try {
      const msg = JSON.parse(ev.nativeEvent.data) as Message;
      if (
        msg.type === "theme" &&
        Object.prototype.hasOwnProperty.call(palettes, msg.theme)
      )
        setTheme(msg.theme);
      else if (msg.type === "map") setPins(msg.pins);
      else if (msg.type === "invite") await Share.share({ message: msg.text });
      else if (msg.type === "pick") {
        const result = await Picker.launchImageLibraryAsync({
          allowsMultipleSelection: true,
          mediaTypes: ["images"],
          quality: 1,
        });
        if (result.canceled) return;
        const urls: string[] = [];
        for (const item of result.assets) {
          const resized = await Manipulator.manipulateAsync(
            item.uri,
            Math.max(item.width, item.height) > 3072
              ? [
                  {
                    resize:
                      item.width >= item.height
                        ? { width: 3072 }
                        : { height: 3072 },
                  },
                ]
              : [],
            {
              compress: 0.92,
              format: Manipulator.SaveFormat.JPEG,
              base64: true,
            },
          );
          if (resized.base64)
            urls.push("data:image/jpeg;base64," + resized.base64);
          await FS.deleteAsync(resized.uri, { idempotent: true });
        }
        post("picked", urls);
      } else if (msg.type === "save" || msg.type === "share") {
        if (!msg.url.startsWith("data:image/jpeg;base64,"))
          throw Error("Expected a JPEG");
        const uri = FS.cacheDirectory + `${appName}-${Date.now()}.jpg`;
        await FS.writeAsStringAsync(uri, msg.url.split(",")[1], {
          encoding: FS.EncodingType.Base64,
        });
        try {
          if (msg.type === "share")
            await Sharing.shareAsync(uri, { mimeType: "image/jpeg" });
          else {
            if (!(await Library.requestPermissionsAsync(true)).granted)
              throw Error("Allow saving photos to continue.");
            await Library.saveToLibraryAsync(uri);
          }
        } finally {
          await FS.deleteAsync(uri, { idempotent: true });
        }
      }
    } catch (err) {
      Alert.alert(
        appName,
        err instanceof Error ? err.message : "Something went wrong.",
      );
    }
  }
  return (
    <SafeAreaView style={styles.root}>
      <StatusBar
        barStyle={theme === "dark" ? "light-content" : "dark-content"}
      />
      <WebView
        style={styles.root}
        ref={ref}
        source={{ uri: origin + "/" }}
        onMessage={receive}
        onLoadEnd={() =>
          NetInfo.fetch().then((s) => post("wifi", s.type === "wifi"))
        }
        onShouldStartLoadWithRequest={(r) => r.url.startsWith(origin + "/")}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
      />
      {pins && (
        <Pins
          theme={theme}
          pins={pins}
          close={() => setPins(null)}
          open={(id) => {
            setPins(null);
            post("openEvent", id);
          }}
        />
      )}
    </SafeAreaView>
  );
}
function makeStyles(theme: Theme) {
  const palette = palettes[theme];
  return StyleSheet.create({
    text: { color: palette.ink },
    root: { flex: 1, backgroundColor: palette.paper },
    header: {
      padding: 18,
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    title: {
      fontFamily:
        theme === "scrapbook"
          ? Platform.OS === "ios"
            ? "Georgia"
            : "serif"
          : undefined,
      fontSize: 26,
      fontWeight: "bold",
      color: palette.green,
    },
    link: { fontSize: 16, fontWeight: "600", color: palette.green },
    iconMarker: { padding: 6 },
    count: {
      position: "absolute",
      bottom: 0,
      right: 0,
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      overflow: "hidden",
      backgroundColor: "#b5492b",
      color: "#fff",
      fontSize: 11,
      fontWeight: "600",
      textAlign: "center",
      lineHeight: 16,
      borderWidth: 1,
      borderColor: palette.print,
    },
    pin: {
      padding: 5,
      backgroundColor: palette.print,
      borderRadius: theme === "scrapbook" ? 1 : 8,
    },
    label: { fontSize: 11, textAlign: "center", color: palette.green },
  });
}
const themeStyles = {
  scrapbook: makeStyles("scrapbook"),
  light: makeStyles("light"),
  dark: makeStyles("dark"),
};
