/**
 * The CORS text the couple pastes on their bucket (plan "Facts checked", F4): only our address, sending and reading,
 * the two headers by name. Pure: guide and tests.
 */
export const r2CorsText = (origin: string) =>
  JSON.stringify(
    [
      {
        AllowedOrigins: [origin],
        AllowedMethods: ["GET", "PUT"],
        AllowedHeaders: ["content-type", "range"],
        MaxAgeSeconds: 3600,
      },
    ],
    null,
    2,
  );
