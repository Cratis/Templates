#!/bin/sh
dotnet new uninstall Cratis.Templates
dotnet pack Cratis.Templates.csproj -c Release -o ./nupkgs
dotnet pack Cratis.Templates.Kotlin.csproj -c Release -o ./nupkgs
dotnet pack Cratis.Templates.Java.csproj -c Release -o ./nupkgs
dotnet pack Cratis.Templates.TypeScript.csproj -c Release -o ./nupkgs
cd ./nupkgs
dotnet new install Cratis.Templates.1.0.0.nupkg
dotnet new install Cratis.Templates.Kotlin.1.0.0.nupkg
dotnet new install Cratis.Templates.Java.1.0.0.nupkg
dotnet new install Cratis.Templates.TypeScript.1.0.0.nupkg
