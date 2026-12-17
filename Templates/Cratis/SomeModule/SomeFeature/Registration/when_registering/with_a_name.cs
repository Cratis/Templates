// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

using Cratis.Specifications;
using Xunit;

namespace CratisApp.SomeModule.SomeFeature.Registration.when_registering;

public class with_a_name : Specification
{
    Register _command = null!;
    (SomeId Id, Registered Event) _result;

    void Establish() => _command = new(new SomeName("Some name"));

    void Because() => _result = _command.Handle();

    [Fact] void should_register_the_name() => _result.Event.Name.ShouldEqual(_command.Name);
    [Fact] void should_assign_an_identity() => _result.Id.ShouldNotEqual(SomeId.NotSet);
}
