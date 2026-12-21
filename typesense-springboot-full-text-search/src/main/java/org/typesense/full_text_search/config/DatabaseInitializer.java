package org.typesense.full_text_search.config;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;

public class DatabaseInitializer {

    private DatabaseInitializer() {
    }

    public static void ensureDatabaseExists() {
        String host = getSetting("DB_HOST");
        String port = getSetting("DB_PORT");
        String dbName = getSetting("DB_NAME");
        String username = getSetting("DB_USER");
        String password = getSetting("DB_PASSWORD");

        if (host == null || port == null || dbName == null) return;

        String baseUrl = "jdbc:postgresql://" + host + ":" + port + "/postgres";

        try (Connection conn = DriverManager.getConnection(baseUrl, username, password);
             Statement stmt = conn.createStatement()) {

            ResultSet rs = stmt.executeQuery(
                    "SELECT 1 FROM pg_database WHERE datname = '" + dbName + "'");

            if (!rs.next()) {
                stmt.execute("CREATE DATABASE " + dbName);
                System.out.println("Database '" + dbName + "' created successfully");
            }
        } catch (Exception e) {
            System.err.println("Failed to create database '" + dbName + "': " + e.getMessage());
        }
    }

    // .env values are loaded as system properties; fall back to real environment variables
    private static String getSetting(String key) {
        String value = System.getProperty(key);
        return value != null ? value : System.getenv(key);
    }
}
