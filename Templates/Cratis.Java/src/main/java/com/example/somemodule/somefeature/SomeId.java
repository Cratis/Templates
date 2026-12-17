// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

package com.example.somemodule.somefeature;

import io.cratis.fundamentals.concepts.ConceptAs;

/**
 * Represents the unique identifier of something in the domain.
 *
 * A concept wraps a single value. The record's {@code value()} implements the
 * Fundamentals contract that Arc and Chronicle both read, so the value flows
 * through commands, events, and read models alike.
 *
 * @param value The wrapped value.
 */
public record SomeId(String value) implements ConceptAs<String> {
}
