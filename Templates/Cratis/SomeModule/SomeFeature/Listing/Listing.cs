using CratisApp.SomeModule.SomeFeature.Registration;
#if cratisSqlite
using Cratis.Chronicle.ReadModels;
#endif

namespace CratisApp.SomeModule.SomeFeature.Listing;

[ReadModel]
[FromEvent<Registered>]
public record Listing(
    Guid Id,
    SomeName Name,
    [SetFromContext<Registered>(nameof(EventContext.EventSourceId))] EventSourceId EventSourceId)
{
#if cratisMongoDb
    public static ISubject<IEnumerable<Listing>> AllListings(IMongoCollection<Listing> collection) =>
        collection.Observe();
#elif cratisSqlite
    public static ISubject<IEnumerable<Listing>> AllListings(IReadModels readModels) =>
        readModels.Observe<Listing>();
#else
    public static ISubject<IEnumerable<Listing>> AllListings(CratisAppDbContext dbContext) =>
        dbContext.Listings.Observe();
#endif
}
