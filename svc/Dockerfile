FROM golang:1.27 AS build
WORKDIR /src
COPY go.mod main.go ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o /svc .

FROM alpine:3.25
COPY --from=build /svc /svc
USER 65534
EXPOSE 8080
ENTRYPOINT ["/svc"]
