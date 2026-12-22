using Cratis.Arc;

var builder = WebApplication.CreateBuilder(args);
builder.AddServiceDefaults();
#if cratisMongoDb
builder.AddCratis(
    configureChronicleBuilder: chronicleBuilder => chronicleBuilder.WithCamelCaseNamingPolicy(),
    configureArcBuilder: arcBuilder => arcBuilder.WithMongoDB(configureMongoDB: mongoBuilder => mongoBuilder.WithCamelCaseNamingPolicy()));
#elif cratisSqlite
// The application reads its read models through Chronicle and must never open the SQLite files itself:
// they are on a Docker volume, and a process outside it does not see Chronicle's file locks, which
// corrupts the data. The read model tables are named as declared, so no camel-case naming policy.
builder.AddCratis();
#else
// Chronicle's SQL sink names tables and columns after the read model (Listings, Id, Name), which is
// what Entity Framework Core maps by default, so the camel-case naming policy is left out here.
builder.AddCratis(
    configureArcBuilder: arcBuilder => arcBuilder.WithEntityFrameworkCore(options => options.ConnectionString =
        builder.Configuration.GetConnectionString("Cratis")!));
#endif

// Keep route skipping paired with CratisProxiesSegmentsToSkip in the project file.
builder.Services.PostConfigure<ArcOptions>(o => o.GeneratedApis.SegmentsToSkipForRoute = "CratisAspire".Split('.').Length);

builder.Services.AddControllers();
builder.Services.AddMvc();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options => options.AddConcepts());

var app = builder.Build();

app.UseRouting();

app.UseDefaultFiles();
app.UseStaticFiles();

app.UseWebSockets();
app.MapControllers();
app.UseCratis();

app.UseSwagger();
app.UseSwaggerUI();
app.MapDefaultEndpoints();
app.MapFallbackToFile("/index.html");

await app.RunAsync();
