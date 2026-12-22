import React from "react";
import { Text, StyleSheet, View, Linking } from "react-native";
import Svg, { Circle, G, Ellipse } from "react-native-svg";

export const Heading = () => {
  return (
    <View style={styles.container}>
      <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>
        React Native Search Bar
      </Text>
      <View style={styles.poweredBy}>
        <Text style={styles.poweredByText}>powered by </Text>
        <Text
          style={styles.typesenseLink}
          onPress={() => Linking.openURL("https://typesense.org/")}
        >
          type<Text style={styles.typesenseBold}>sense</Text>
        </Text>
        <Text style={styles.poweredByText}> & </Text>
        <ReactNativeLogo size={20} color="#087EA4" />
      </View>
    </View>
  );
};

function ReactNativeLogo({ size = 120, color = "#61DAFB" }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="-11.5 -10.23174 23 20.46348"
      style={styles.logo}
    >
      <Circle cx="0" cy="0" r="2.05" fill={color} />
      <G fill="none" stroke={color} strokeWidth="1">
        <Ellipse rx="11" ry="4.2" />
        <Ellipse rx="11" ry="4.2" transform="rotate(60)" />
        <Ellipse rx="11" ry="4.2" transform="rotate(120)" />
      </G>
    </Svg>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 16,
    paddingBottom: 12,
    paddingHorizontal: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: "#111827",
    marginBottom: 10,
    letterSpacing: 0.3,
  },
  poweredBy: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: "#ffffff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  poweredByText: {
    fontSize: 14,
    color: "#4b5563",
    fontWeight: "400",
    marginRight: 4,
  },
  typesenseLink: {
    fontSize: 14,
    color: "#e5426d",
    fontWeight: "600",
    marginRight: 4,
  },
  typesenseBold: {
    fontWeight: "800",
  },
  logo: {
    marginLeft: 4,
    marginTop: -2,
  },
});
